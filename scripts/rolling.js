/**
 * Rolling for a request row through the actor's own dnd5e roll methods, with
 * no chat message of their own: the result lives on the request card. Also
 * the after-the-fact changes (advantage, disadvantage, reroll).
 */
import { parsePick, isRestPick } from './rules.js';

/** Who sees the 3D dice, by the card's roll mode. */
function audience(rollMode) {
  const gms = game.users.filter(u => u.isGM).map(u => u.id);
  if (rollMode === 'gm') return { whisper: [...new Set([...gms, game.user.id])], blind: false };
  if (rollMode === 'blind') return { whisper: gms, blind: true };
  return { whisper: null, blind: false };
}

/** Throw Dice So Nice dice if it's on, else play the dice sound. */
export async function showDice(roll, rollMode) {
  if (game.dice3d?.isEnabled?.()) {
    const { whisper, blind } = audience(rollMode);
    await game.dice3d.showForRoll(roll, game.user, true, whisper, blind);
  } else {
    foundry.audio.AudioHelper.play({ src: CONFIG.sounds.dice });
  }
}

/**
 * Roll one row. Returns the evaluated roll, `{ rested: true }` for a rest, or
 * null when the actor can't roll it (a death save above 0 HP) or it was cancelled.
 * @param {Actor} actor
 * @param {{pick: string, ability?: string}} request
 * @param {{dc?: number|null, rollMode?: string, event?: Event}} [opts]
 */
export async function rollFor(actor, { pick, ability }, { dc = null, rollMode = 'public', event } = {}) {
  const { kind, key } = parsePick(pick);
  const config = { event };
  if (dc != null) config.target = dc;
  const dialog = { configure: false };
  const message = { create: false };
  let rolls;
  switch (kind) {
    case 'save': rolls = await actor.rollSavingThrow({ ...config, ability: key }, dialog, message); break;
    case 'check': rolls = await actor.rollAbilityCheck({ ...config, ability: key }, dialog, message); break;
    // No ability: dnd5e's merge would take a null over the actor's own, so leave the key out.
    case 'skill': rolls = await actor.rollSkill({ ...config, skill: key, ...(ability ? { ability } : {}) }, dialog, message); break;
    case 'tool': rolls = await actor.rollToolCheck({ ...config, tool: key, ...(ability ? { ability } : {}) }, dialog, message); break;
    case 'dice': rolls = [await new Roll(key, actor.getRollData()).evaluate()]; break;
    case 'other': {
      if (isRestPick(pick)) {
        const result = await actor[key === 'short' ? 'shortRest' : 'longRest']();
        return result === false || result == null ? null : { rested: true };
      }
      if (key === 'death') rolls = await actor.rollDeathSave(config, dialog, message);
      else if (key === 'conc') rolls = await actor.rollConcentration(config, dialog, message);
      else if (key === 'init') rolls = [await rollInitiative(actor)];
      break;
    }
  }
  const roll = Array.isArray(rolls) ? rolls[0] : rolls;
  if (!roll) return null;
  await showDice(roll, rollMode);
  return roll;
}

/** Roll initiative and, if the actor is in the current combat, set it there. */
async function rollInitiative(actor) {
  const roll = actor.getInitiativeRoll();
  await roll.evaluate();
  const combatants = game.combat?.combatants.filter(c => c.actor === actor) ?? [];
  for (const c of combatants) {
    if (c.isOwner) await c.update({ initiative: roll.total });
  }
  return roll;
}

/**
 * Change a d20 roll to advantage ('adv'), disadvantage ('dis') or back to a
 * single die ('normal'), keeping the dice already rolled. A second d20 is
 * rolled only when the roll has just one.
 * @param {object} rollData  A serialized roll.
 * @param {'adv'|'dis'|'normal'} mode
 * @param {string} rollMode  The card's roll mode, for who sees the new die.
 * @returns {Promise<Roll>}
 */
export async function changeAdvantage(rollData, mode, rollMode) {
  const roll = Roll.fromData(rollData);
  const die = roll.dice.find(d => d.faces === 20);
  if (!die) return roll;
  const final = () => die.results.filter(r => !r.rerolled);
  if (mode !== 'normal' && final().length < 2) {
    const extra = await new Roll('1d20').evaluate();
    await showDice(extra, rollMode);
    die.results.push({ result: extra.total, active: true });
  }
  const results = final();
  for (const r of results) { r.active = true; delete r.discarded; }
  let keep = results[0];
  if (mode === 'adv') keep = results.reduce((a, b) => (b.result > a.result ? b : a));
  if (mode === 'dis') keep = results.reduce((a, b) => (b.result < a.result ? b : a));
  for (const r of results) if (r !== keep) { r.active = false; r.discarded = true; }

  die.number = mode === 'normal' ? 1 : results.length;
  die.modifiers = die.modifiers.filter(m => !/^(adv|dis|kh|kl)/.test(m));
  if (mode !== 'normal') die.modifiers.push(mode === 'adv' ? 'kh' : 'kl');
  const ADV = CONFIG.Dice.D20Roll.ADV_MODE;
  const advantageMode = mode === 'adv' ? ADV.ADVANTAGE : (mode === 'dis' ? ADV.DISADVANTAGE : ADV.NORMAL);
  roll.options.advantageMode = advantageMode;
  if (die.options) die.options.advantageMode = advantageMode;
  roll._total = roll._evaluateTotal();
  roll.resetFormula();
  return roll;
}

/** 'adv', 'dis' or 'normal', from a serialized roll. */
export function advantageOf(rollData) {
  const mode = rollData?.options?.advantageMode;
  const ADV = CONFIG.Dice.D20Roll.ADV_MODE;
  if (mode === ADV.ADVANTAGE) return 'adv';
  if (mode === ADV.DISADVANTAGE) return 'dis';
  return 'normal';
}
