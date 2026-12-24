/** Who can see and change what. The GM's client checks every player change here. */
import { isFinalPick, sideOptions } from './picks.js';

export function canSeeResult(rollMode, { isGM, isOwner }) {
  if (isGM || rollMode === 'public') return true;
  return rollMode === 'gm' && isOwner;
}

/** Early marks can give away a hidden DC, so players wait until everyone has rolled. */
export function isJudged({ isGM, visible, rolled, rest, showDc, override, knownDc, allRolled }) {
  if (!visible || !rolled || rest) return false;
  return isGM || allRolled || showDc || !!override || !!knownDc;
}

/** The GM always gets both marks so they can click either one. */
export function marksFor({ isGM, judged, ok }) {
  if (!judged) return [];
  if (isGM) return ['success', 'fail'];
  if (ok == null) return [];
  return [ok ? 'success' : 'fail'];
}

/** With a hidden DC, scores can give the DC away. */
export function showContestScores({ isGM, hiddenDc, compare, pending }) {
  if (isGM || !hiddenDc) return true;
  return compare === 'successes' && !pending;
}

export function canChangeRoll({ isGM, isOwner, rolled, final, allowReroll }) {
  if (!rolled || final) return false;
  return isGM || (isOwner && allowReroll);
}

/** The parts of a change this user is allowed to make, or null. */
export function allowedPatch(side, row, { patch, first = false }, { isGM, isOwner, allowReroll }) {
  const rolled = !!row.roll || row.done;
  // Two people rolled the same row at once, keep the one that got here first.
  if (first && rolled) return null;

  const mayRoll = isGM || (rolled
    ? canChangeRoll({ isGM, isOwner, rolled, final: isFinalPick(side.pick), allowReroll })
    : isOwner);

  const allowed = {};
  if ('override' in patch && isGM) allowed.override = patch.override;
  if (mayRoll) {
    if ('roll' in patch) allowed.roll = patch.roll;
    if ('done' in patch) allowed.done = patch.done;
    if ('pick' in patch && (patch.pick === '' || sideOptions(side).includes(patch.pick))) allowed.pick = patch.pick;
  }
  return Object.keys(allowed).length ? allowed : null;
}
