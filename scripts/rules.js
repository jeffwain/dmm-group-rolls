/**
 * Pure rules for roll requests: no Foundry globals, so node --test can run
 * them. A request is a pick ("skill:prc", "dice:2d6", "other:death") plus an
 * ability for skills and tools.
 */

export const ROLL_MODES = ['public', 'gm', 'blind'];
export const REQUEST_MODES = ['roll', 'group', 'contest'];

/** Rolls that get advantage, disadvantage and a DC. */
const D20_OTHER = new Set(['death', 'conc', 'init']);

/** @param {string} pick */
export function parsePick(pick) {
  const [kind, ...rest] = String(pick ?? '').split(':');
  return { kind, key: rest.join(':') };
}

/** Kinds a request can offer several of, for each roller to choose from. */
const MULTI_KINDS = new Set(['save', 'check', 'skill', 'tool']);

export function isMultiPick(pick) {
  return MULTI_KINDS.has(parsePick(pick).kind);
}

/** A side's options: its picks, or the single pick on cards made before there could be several. */
export function sideOptions({ pick, picks }) {
  return picks?.length ? [...picks] : [pick];
}

/**
 * Shift-click: add the pick to the options, or take it out. Dice and other
 * rolls can't be offered alongside anything, so they replace the options.
 * The last option stays.
 * @param {string[]} picks
 * @param {string} pick
 */
export function togglePick(picks, pick) {
  if (!isMultiPick(pick) || !picks.every(isMultiPick)) return [pick];
  if (!picks.includes(pick)) return [...picks, pick];
  return picks.length > 1 ? picks.filter(p => p !== pick) : picks;
}

/**
 * The option with the highest modifier. The first wins a tie, and one with
 * no modifier (null) loses to any number.
 * @param {string[]} options
 * @param {(pick: string) => number|null} modifierOf
 */
export function bestOption(options, modifierOf) {
  let best = options[0];
  let bestMod = null;
  for (const option of options) {
    const mod = modifierOf(option);
    if (mod != null && (bestMod == null || mod > bestMod)) { best = option; bestMod = mod; }
  }
  return best;
}

/** "Arcana", "Arcana or History", "Arcana, Investigation or History". */
export function orList(names) {
  return orParts(names).map(p => p.text).join('');
}

/** orList in pieces, so the names can be styled apart from the commas and "or". */
export function orParts(names) {
  return names.flatMap((text, i) => {
    const sep = i === 0 ? [] : [{ text: i === names.length - 1 ? ' or ' : ', ', name: false }];
    return [...sep, { text, name: true }];
  });
}

/** Whether the pick rolls a d20 the card can give advantage to. */
export function isD20Pick(pick) {
  const { kind, key } = parsePick(pick);
  if (['save', 'check', 'skill', 'tool'].includes(kind)) return true;
  if (kind === 'other') return D20_OTHER.has(key);
  return kind === 'dice' && /^1?d20$/i.test(key);
}

/**
 * Whether "Hide roll type" applies: one d20 check, save or other d20 roll.
 * Several options need their names shown so players can choose, and dice and
 * rests have no type to hide.
 */
export function canHideType(picks) {
  if (picks.length !== 1) return false;
  return isD20Pick(picks[0]) && parsePick(picks[0]).kind !== 'dice';
}

/** Rests have no roll: the row is done when the rest is. */
export function isRestPick(pick) {
  const { kind, key } = parsePick(pick);
  return kind === 'other' && (key === 'short' || key === 'long');
}

/** The DC a pick uses: death saves are always 10. */
export function effectiveDc(pick, dc) {
  const { kind, key } = parsePick(pick);
  if (kind === 'other' && key === 'death') return 10;
  if (kind === 'other' && (key === 'init' || isRestPick(pick))) return null;
  return Number.isFinite(dc) ? dc : null;
}

/**
 * true = success, false = failure, null = nothing to judge yet.
 * A GM override wins over the DC.
 * @param {{total: number|null, dc: number|null, override?: string}} row
 */
export function outcome({ total, dc, override }) {
  if (override === 'success') return true;
  if (override === 'fail') return false;
  if (total == null || dc == null) return null;
  return total >= dc;
}

/**
 * The pick a dnd5e request handler stands for, from the request's roll config.
 * Tidy's group sheet posts ability checks with its own handler.
 */
const REQUEST_PICKS = {
  skill: data => data.skill && `skill:${data.skill}`,
  save: data => data.ability && `save:${data.ability}`,
  'tidy5e-sheet.ability': data => data.ability && `check:${data.ability}`,
};

/**
 * This card's system data for a dnd5e `request` message, or null to leave it
 * to dnd5e (rests, other modules' handlers, nothing to roll).
 * dnd5e's per-target `user` has no place here: any owner can roll a row.
 * @param {{handler: string, data?: object, targets?: {actor: string}[]}} request
 */
export function requestToCard({ handler, data = {}, targets = [] }) {
  const pick = REQUEST_PICKS[handler]?.(data);
  const rows = targets.filter(t => t?.actor).map(t => ({ actor: t.actor }));
  if (!pick || !rows.length) return null;
  const ability = parsePick(pick).kind === 'skill' ? (data.ability ?? null) : null;
  return {
    mode: 'roll', rollMode: 'public',
    dc: Number.isFinite(data.target) ? data.target : null, showDc: false,
    sides: [{ pick, ability, rows }],
  };
}

/**
 * Whether this viewer may see how a row went. The GM always may. A player may
 * once every entrant has rolled, or sooner when the DC is shown, the GM has
 * marked the row, or it's a death save (always DC 10).
 */
export function isJudged({ isGM, visible, rolled, rest, showDc, override, dc, allRolled }) {
  if (!visible || !rolled || rest) return false;
  return isGM || allRolled || showDc || !!override || dc === 10;
}

/** Who gets a rolled row's controls (clear, reroll, advantage). */
export function canChangeRoll({ isGM, isOwner, rolled, rest, allowReroll }) {
  if (!rolled || rest) return false;
  return isGM || (isOwner && allowReroll);
}

/**
 * Which marks a row shows. The GM always gets both, to mark by hand; a player
 * sees only the one that applies, and none when there's nothing to judge.
 * @param {{isGM: boolean, judged: boolean, ok: boolean|null}} row
 *   judged: the row is rolled and this viewer may see how it went.
 * @returns {('success'|'fail')[]}
 */
export function marksFor({ isGM, judged, ok }) {
  if (!judged) return [];
  if (isGM) return ['success', 'fail'];
  if (ok === true) return ['success'];
  if (ok === false) return ['fail'];
  return [];
}

/**
 * Successes one passing roll is worth when scored "one per N over the DC":
 * 1 for passing, plus 1 for each full `step` it beats the DC by. A failure is 0.
 */
export function margin(total, dc, step) {
  if (total == null || dc == null || total < dc) return 0;
  return 1 + Math.floor((total - dc) / Math.max(1, step));
}

/**
 * What one row adds to a group roll: 0 for a failure, else 1, or with points
 * scoring 1 plus 1 per full step over the DC.
 * @param {{total: number|null, dc: number|null, override?: string}} row
 * @param {{score: 'count'|'points', step: number}} group
 */
export function rowSuccesses(row, { score, step }) {
  if (!outcome(row)) return 0;
  // A pass the GM marked by hand, short of the DC, still counts once.
  return score === 'points' ? Math.max(1, margin(row.total, row.dc, step)) : 1;
}

/**
 * A group roll: successes in total, or points per step over the DC.
 * @param {{total: number|null, dc: number|null, override?: string}[]} rows
 * @param {{need: number, score: 'count'|'points', step: number}} group
 */
export function groupResult(rows, { need, score, step }) {
  const rolled = rows.filter(r => r.total != null || r.override);
  const value = rolled.reduce((sum, r) => sum + rowSuccesses(r, { score, step }), 0);
  const pending = rolled.length < rows.length;
  const passed = value >= need ? true : (pending ? null : false);
  return { value, need, passed, pending };
}

/**
 * A contest: each side's total (summed when several roll), or its successes.
 * With a DC, a total scores only what it beats the DC by, and if neither side
 * scores anything nobody wins.
 * winner is 0, 1, 'tie', 'none', or null while rolls are missing.
 * @param {{total: number|null, dc: number|null, override?: string}[][]} sides
 * @param {'total'|'successes'} compare
 */
export function contestResult(sides, compare = 'total') {
  const score = r => (r.dc == null ? (r.total ?? 0) : Math.max(0, (r.total ?? 0) - r.dc));
  const values = sides.map(rows => compare === 'successes'
    ? rows.filter(r => outcome(r)).length
    : rows.reduce((sum, r) => sum + score(r), 0));
  const pending = sides.some(rows => !rows.length || rows.some(r => r.total == null));
  if (pending) return { values, winner: null, pending };
  const hasDc = sides.some(rows => rows.some(r => r.dc != null));
  if (hasDc && values.every(v => v === 0)) return { values, winner: 'none', pending };
  const winner = values[0] === values[1] ? 'tie' : (values[0] > values[1] ? 0 : 1);
  return { values, winner, pending };
}

/**
 * What a viewer may see of one row's result.
 * public: everyone. gm: the GM and the row's owner. blind: the GM only.
 */
export function canSeeResult(rollMode, { isGM, isOwner }) {
  if (isGM || rollMode === 'public') return true;
  if (rollMode === 'gm') return isOwner;
  return false;
}

/** "+3", "−1" (true minus sign), "" for null. */
export function signed(n) {
  if (n == null || !Number.isFinite(n)) return '';
  return n < 0 ? `\u2212${Math.abs(n)}` : `+${n}`;
}

/** "a" or "an" before a word, by its first letter. */
export function article(word) {
  return /^[aeiou]/i.test(String(word ?? '')) ? 'an' : 'a';
}

/** A short "Who" label for a contest side: "Milton & Eset", "Milton, Eset +2". */
export function whoLabel(names) {
  const first = names.map(n => String(n).split(' ')[0]);
  if (!first.length) return '';
  if (first.length <= 2) return first.join(' & ');
  return `${first.slice(0, 2).join(', ')} +${first.length - 2}`;
}

/**
 * The actor list's order: checked actors in the order they were checked, so a
 * new tick lands at the bottom of them; then pinned, then everyone else, each
 * in listed order.
 */
export function orderActors(listed, { sel, pins }) {
  const checked = sel.filter(u => listed.includes(u));
  const pinned = new Set(pins);
  const rest = listed.filter(u => !sel.includes(u));
  return [...checked, ...rest.filter(u => pinned.has(u)), ...rest.filter(u => !pinned.has(u))];
}

/** Ticks each actor not already ticked, after the current selection. */
export function addToSelection(sel, uuids) {
  return [...new Set([...sel, ...uuids])];
}
