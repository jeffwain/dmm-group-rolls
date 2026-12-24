/** A pick is one thing to roll, as "kind:key", e.g. "skill:prc", "dice:2d6", "other:death". */

const CHECKS_AND_SAVES = new Set(['save', 'check', 'skill', 'tool']);
const D20_OTHERS = new Set(['death', 'conc', 'init']);

export function parsePick(pick) {
  const [kind, ...rest] = String(pick ?? '').split(':');
  return { kind, key: rest.join(':') };
}

const isCheckOrSave = pick => CHECKS_AND_SAVES.has(parsePick(pick).kind);

export function isD20Pick(pick) {
  const { kind, key } = parsePick(pick);
  if (kind === 'other') return D20_OTHERS.has(key);
  if (kind === 'dice') return /^1?d20$/i.test(key);
  return isCheckOrSave(pick);
}

export function isRestPick(pick) {
  const { kind, key } = parsePick(pick);
  return kind === 'other' && (key === 'short' || key === 'long');
}

export function isDeathPick(pick) {
  const { kind, key } = parsePick(pick);
  return kind === 'other' && key === 'death';
}

/** Rests and death saves change the actor right away, so we can't undo or reroll them. */
export function isFinalPick(pick) {
  return isRestPick(pick) || isDeathPick(pick);
}

/** Only a single skill or tool can swap its ability. */
export function hasAbilityChoice(picks) {
  return picks.length === 1 && ['skill', 'tool'].includes(parsePick(picks[0]).kind);
}

/** Players need to see the names to choose between several, so those can't be hidden. */
export function canHideType(picks) {
  return picks.length === 1 && isD20Pick(picks[0]) && parsePick(picks[0]).kind !== 'dice';
}

export function takesDc(picks) {
  return picks.every(p => parsePick(p).kind !== 'other');
}

export function effectiveDc(pick, dc) {
  if (isDeathPick(pick)) return 10;
  if (isRestPick(pick) || pick === 'other:init') return null;
  return Number.isFinite(dc) ? dc : null;
}

/** Cards from before v1.1.0 only have a single `pick`. */
export function sideOptions({ pick, picks }) {
  return picks?.length ? [...picks] : [pick];
}

/** Dice and the Other row can't be combined with anything, so they replace what's picked. */
export function togglePick(picks, pick) {
  if (!isCheckOrSave(pick) || !picks.every(isCheckOrSave)) return [pick];
  if (!picks.includes(pick)) return [...picks, pick];
  return picks.length > 1 ? picks.filter(p => p !== pick) : picks;
}

const REQUEST_PICKS = {
  skill: data => data.skill && `skill:${data.skill}`,
  save: data => data.ability && `save:${data.ability}`,
  // Tidy's group sheet has its own handler for ability checks.
  'tidy5e-sheet.ability': data => data.ability && `check:${data.ability}`,
};

/** Turns a dnd5e group request into our card data. Null leaves it to dnd5e (rests, other modules). */
export function requestToCard({ handler, data = {}, targets = [] }) {
  const pick = REQUEST_PICKS[handler]?.(data);
  const rows = targets.filter(target => target?.actor).map(target => ({ actor: target.actor }));
  if (!pick || !rows.length) return null;
  return {
    mode: 'roll',
    rollMode: 'public',
    dc: Number.isFinite(data.target) ? data.target : null,
    showDc: false,
    sides: [{ pick, ability: handler === 'skill' ? (data.ability ?? null) : null, rows }],
  };
}
