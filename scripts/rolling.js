/** Rolls with the actor's own dnd5e methods, minus their chat messages. Results go on our card instead. */
import { isRestPick, parsePick } from './rules/picks.js';

function diceAudience(rollMode) {
  const gms = game.users.filter(u => u.isGM).map(u => u.id);
  if (rollMode === 'gm') return { whisper: [...new Set([...gms, game.user.id])], blind: false };
  if (rollMode === 'blind') return { whisper: gms, blind: true };
  return { whisper: null, blind: false };
}

/** Dice So Nice if it's on, otherwise just the sound. */
async function showDice(roll, rollMode) {
  if (game.dice3d?.isEnabled?.()) {
    const { whisper, blind } = diceAudience(rollMode);
    await game.dice3d.showForRoll(roll, game.user, true, whisper, blind);
  } else {
    foundry.audio.AudioHelper.play({ src: CONFIG.sounds.dice });
  }
}

/** Null if it was cancelled or dnd5e refused it (e.g. a death save above 0 HP). */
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
    // A null ability would replace the actor's own, so leave it out.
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
      else if (key === 'init') rolls = [await actor.getInitiativeRoll()?.evaluate()];
      break;
    }
  }
  const roll = Array.isArray(rolls) ? rolls[0] : rolls;
  if (!roll) return null;
  await showDice(roll, rollMode);
  return roll;
}

export async function setInitiative(actor, total) {
  const combatants = game.combat?.combatants.filter(c => c.actor === actor) ?? [];
  for (const c of combatants) {
    if (c.isOwner) await c.update({ initiative: total });
  }
}

/** What's on the table, kept or dropped. Dice lost to a reroll (e.g. Halfling Luck) don't count. */
const diceOnTable = results => results.filter(r => r.active || r.discarded);

/** Keeps the first, best or worst die and drops the rest. Changes `results` in place. */
export function keepResult(results, mode) {
  const value = r => r.count ?? r.result;
  const dice = diceOnTable(results);
  let keep = dice[0];
  if (mode === 'adv') keep = dice.reduce((a, b) => (value(b) > value(a) ? b : a));
  if (mode === 'dis') keep = dice.reduce((a, b) => (value(b) < value(a) ? b : a));
  for (const r of dice) {
    r.active = r === keep;
    if (r === keep) delete r.discarded;
    else r.discarded = true;
  }
}

/**
 * Changes a finished roll to 'adv', 'dis' or 'normal' and keeps the dice already rolled.
 * Only rolls a second d20 if there isn't one yet.
 */
export async function changeAdvantage(rollData, mode, rollMode) {
  const roll = Roll.fromData(rollData);
  const die = roll.dice.find(d => d.faces === 20);
  if (!die) return roll;
  die.modifiers = die.modifiers.filter(m => !/^(adv|dis|kh|kl)/.test(m));
  if (mode !== 'normal' && diceOnTable(die.results).length < 2) {
    // Same modifiers as the first die (Reliable Talent, Halfling Luck).
    const extra = await new Roll(`1d20${die.modifiers.join('')}`).evaluate();
    await showDice(extra, rollMode);
    die.results.push(...extra.dice[0].results);
  }
  keepResult(die.results, mode);

  die.number = mode === 'normal' ? 1 : diceOnTable(die.results).length;
  if (mode !== 'normal') die.modifiers.push(mode === 'adv' ? 'kh' : 'kl');
  const ADV = CONFIG.Dice.D20Roll.ADV_MODE;
  const advantageMode = mode === 'adv' ? ADV.ADVANTAGE : (mode === 'dis' ? ADV.DISADVANTAGE : ADV.NORMAL);
  roll.options.advantageMode = advantageMode;
  if (die.options) die.options.advantageMode = advantageMode;
  roll._total = roll._evaluateTotal();
  roll.resetFormula();
  return roll;
}

export function advantageOf(rollData) {
  const mode = rollData?.options?.advantageMode;
  const ADV = CONFIG.Dice.D20Roll.ADV_MODE;
  if (mode === ADV.ADVANTAGE) return 'adv';
  if (mode === ADV.DISADVANTAGE) return 'dis';
  return 'normal';
}
