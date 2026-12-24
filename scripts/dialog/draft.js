/** The request while it's being put together. Presets are saved copies of one. */
import { defaultAbility } from '../catalog.js';
import { t } from '../i18n.js';
import { canHideType, hasAbilityChoice, isFinalPick, takesDc, togglePick } from '../rules/picks.js';
import { nameWithAbility, optionsName, pickTitle } from '../wording.js';
import { findActors, whoCantRoll } from './actors.js';

const newSide = (pick, ability) => ({ picks: [pick], ability, sel: [] });

export const newDraft = () => ({
  mode: 'roll', side: 0,
  dc: '', showDc: false, includeDc: true,
  hideType: false, resolve: 'chat', rollMode: 'public', note: '', diceText: '',
  need: 3, score: 'count', step: 5, compare: 'total',
  // Contests use both sides, everything else only uses the first.
  sides: [newSide('skill:prc', 'wis'), newSide('skill:ath', 'str')],
  seeded: false,
});

export function draftFromPreset(snapshot) {
  const draft = { ...newDraft(), ...foundry.utils.deepClone(snapshot), seeded: true };
  // Presets from before v1.1.0 only have a single `pick`.
  draft.sides = draft.sides.map(({ pick, picks, ...side }) => ({ ...side, picks: picks?.length ? picks : [pick] }));
  return draft;
}

export const isContest = draft => draft.mode === 'contest';

export const activeSides = draft => (isContest(draft) ? draft.sides : [draft.sides[0]]);

export const currentSide = draft => draft.sides[isContest(draft) ? draft.side : 0];

/** Nobody can be on both sides of a contest. */
export function opposingActors(draft, side) {
  return new Set(isContest(draft) ? draft.sides.find(other => other !== side).sel : []);
}

export function setPick(draft, pick) {
  const side = currentSide(draft);
  side.picks = [pick];
  side.ability = defaultAbility(pick) ?? side.ability;
  // Move on to the second roll after picking the first.
  if (isContest(draft)) draft.side = 1;
}

export function toggleOption(draft, pick) {
  const side = currentSide(draft);
  const [previous] = side.picks;
  side.picks = togglePick(side.picks, pick);
  const [first, ...others] = side.picks;
  if (!others.length && first !== previous) side.ability = defaultAbility(first) ?? side.ability;
}

export const draftTakesDc = draft => activeSides(draft).every(side => takesDc(side.picks));

export const draftCanHideType = draft => activeSides(draft).every(side => canHideType(side.picks));

export function draftDc(draft) {
  const dc = Number.parseInt(draft.dc);
  return draft.includeDc && draftTakesDc(draft) && Number.isFinite(dc) ? dc : null;
}

export function whyPickUnavailable(draft, actors, pick) {
  if (draft.mode !== 'roll' && isFinalPick(pick)) return t('DMMGR.REQUEST.Warning.StandardOnly');
  return whoCantRoll(actors, pick);
}

export function whyModeUnavailable(draft, mode) {
  if (mode === 'roll' || mode === draft.mode) return '';
  return draft.sides[0].picks.some(isFinalPick) ? t('DMMGR.REQUEST.Warning.StandardOnly') : '';
}

/** Presets and later selections can leave a roll that its actors can't make. */
export function whyBlocked(draft) {
  for (const side of activeSides(draft)) {
    const actors = findActors(side.sel);
    for (const pick of side.picks) {
      const reason = whyPickUnavailable(draft, actors, pick);
      if (reason) return t('DMMGR.REQUEST.Warning.Blocked', { roll: pickTitle(pick, null), reason });
    }
  }
  return '';
}

function sideName({ picks, ability }) {
  if (picks.length > 1) return optionsName(picks).name;
  return hasAbilityChoice(picks) ? nameWithAbility(picks[0], ability) : pickTitle(picks[0], null);
}

/** Default preset name, e.g. "Perception (WIS) DC 15", "Athletics (STR) vs Acrobatics (DEX)". */
export function draftName(draft) {
  const [first, second] = draft.sides.map(sideName);
  if (isContest(draft)) return t('DMMGR.ROLL.Versus', { first, second });
  const name = draft.mode === 'group' ? t('DMMGR.PRESET.Name.Group', { name: first }) : first;
  const dc = draftDc(draft);
  return dc === null ? name : t('DMMGR.PRESET.Name.WithDC', { name, dc });
}

export function cardDataFrom(draft) {
  const dc = draftDc(draft);
  const { mode, rollMode, need, score, step, compare } = draft;
  return {
    mode, rollMode, need, score, step, compare, dc,
    showDc: dc !== null && draft.showDc,
    hideType: draft.hideType && draftCanHideType(draft),
    note: draft.note.trim(),
    sides: activeSides(draft).map(({ picks, ability, sel }) => ({
      pick: picks[0],
      picks,
      ability: hasAbilityChoice(picks) ? ability : null,
      rows: sel.map(actor => ({ actor })),
    })),
  };
}
