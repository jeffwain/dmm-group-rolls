/** What the card shows, which depends on who's looking at it. */
import { bestOptionFor, modifierLabel } from '../catalog.js';
import { MODULE_ID, REROLL_SETTING } from '../constants.js';
import { plural, t } from '../i18n.js';
import { advantageOf } from '../rolling.js';
import { canChangeRoll, canSeeResult, isJudged, marksFor, showContestScores } from '../rules/permissions.js';
import { effectiveDc, isD20Pick, isDeathPick, isFinalPick, isRestPick, sideOptions } from '../rules/picks.js';
import { contestResult, groupResult, outcome, rowSuccesses } from '../rules/scoring.js';
import { cardHeading, contestLead, optionLabel, whoLabel } from '../wording.js';

const MARKS = {
  success: { kind: 'success', icon: 'fa-check', label: 'DMMGR.CARD.Action.MarkSuccess' },
  fail: { kind: 'fail', icon: 'fa-xmark', label: 'DMMGR.CARD.Action.MarkFailure' },
};

const ADVANTAGE_LABELS = {
  adv: 'DMMGR.CARD.Advantage.Abbreviation',
  dis: 'DMMGR.CARD.Disadvantage.Abbreviation',
};

export const isRolled = row => !!row.roll || row.done;

export const canChangeRow = (actor, row, side) => canChangeRoll({
  isGM: game.user.isGM,
  isOwner: !!actor?.isOwner,
  rolled: !!row?.roll,
  final: isFinalPick(side.pick),
  allowReroll: game.settings.get(MODULE_ID, REROLL_SETTING),
});

/** A row the way rules/scoring.js wants it. */
const scoreOf = (card, side, row) => ({
  total: row.roll?.total ?? null,
  dc: effectiveDc(side.pick, card.dc),
  override: row.override,
});

export function cardView(card) {
  const { isGM } = game.user;
  const allRolled = card.sides.every(side => side.rows.every(isRolled));
  const viewer = { isGM, allRolled };
  return {
    isGM,
    sides: card.sides.map((side, index) => ({
      heading: headingFor(card, side, index, isGM),
      rows: side.rows.map((row, r) => ({ side: index, index: r, ...rowView(card, side, row, viewer) })),
    })),
    summary: summaryView(card, viewer),
    note: card.note,
    remaining: isGM && !allRolled,
  };
}

function headingFor(card, side, index, isGM) {
  return cardHeading({
    picks: sideOptions(side),
    ability: side.ability,
    dc: card.dc,
    showDc: card.showDc,
    hideType: card.hideType,
    lead: card.mode === 'contest' ? contestLead(index) : null,
    isGM,
  });
}

function rowView(card, side, row, { isGM, allRolled }) {
  const actor = fromUuidSync(row.actor);
  const isOwner = !!actor?.isOwner;
  const rolled = isRolled(row);
  const canRoll = isOwner && !rolled;
  const visible = canSeeResult(card.rollMode, { isGM, isOwner });
  const options = sideOptions(side);
  const isD20 = isD20Pick(side.pick);
  const advantage = row.roll && isD20 ? advantageOf(row.roll) : 'normal';

  return {
    name: actor?.name ?? t('COMMON.Unknown'),
    img: actor?.img ?? 'icons/svg/mystery-man.svg',
    pending: !rolled,
    rested: row.done && !row.roll,
    canRoll,
    canEdit: isGM && !isFinalPick(side.pick),
    canRetro: canChangeRow(actor, row, side),
    choices: canRoll ? choicesFor(actor, options) : [],
    used: options.length > 1 && row.pick ? optionLabel(row.pick, options) : '',
    visible,
    total: row.roll?.total,
    d20: isD20,
    advOn: advantage === 'adv',
    disOn: advantage === 'dis',
    advLabel: advantage in ADVANTAGE_LABELS ? t(ADVANTAGE_LABELS[advantage]) : '',
    canMark: isGM,
    marks: marksView(card, side, row, { isGM, allRolled, visible, rolled }),
  };
}

/** Starts on whichever option the actor is best at. */
function choicesFor(actor, options) {
  if (options.length < 2) return [];
  const best = bestOptionFor(actor, options);
  return options.map(pick => ({
    pick,
    selected: pick === best,
    label: `${optionLabel(pick, options)} ${modifierLabel(actor, pick, null)}`.trim(),
  }));
}

function marksView(card, side, row, { isGM, allRolled, visible, rolled }) {
  const score = scoreOf(card, side, row);
  const ok = outcome(score);
  const judged = isJudged({
    isGM, visible, rolled, allRolled,
    rest: isRestPick(side.pick),
    showDc: card.showDc,
    override: row.override,
    // Everyone knows a death save is DC 10, but marking it early would give away a hidden roll type.
    knownDc: isDeathPick(side.pick) && !card.hideType,
  });
  const worth = card.mode === 'group' ? rowSuccesses(score, card) : 1;
  return marksFor({ isGM, judged, ok }).map(kind => ({
    ...MARKS[kind],
    on: kind === 'success' ? ok === true : ok === false,
    count: kind === 'success' && worth > 1 ? `${worth}×` : '',
  }));
}

function summaryView(card, viewer) {
  if (!viewer.isGM && card.rollMode !== 'public') return null;
  if (card.mode === 'group' && card.sides.length) return groupSummary(card, viewer);
  if (card.mode === 'contest' && card.sides.length === 2) return contestSummary(card, viewer);
  return null;
}

function waitingLabel({ isGM, allRolled }) {
  if (!allRolled) return t('DMMGR.CARD.Summary.WaitingForRolls');
  return t(isGM ? 'DMMGR.CARD.Summary.MarkRolls' : 'DMMGR.CARD.Summary.WaitingForGM');
}

function groupSummary(card, viewer) {
  if (!viewer.isGM && !card.showDc) return null;
  const [side] = card.sides;
  const { value, need, passed } = groupResult(side.rows.map(row => scoreOf(card, side, row)), card);
  const text = plural('DMMGR.CARD.Summary.Successes', need, { value });
  if (passed === null) return { text, state: 'pending', label: waitingLabel(viewer) };
  return passed
    ? { text, state: 'success', label: t('DMMGR.CARD.Summary.GroupSucceeds') }
    : { text, state: 'fail', label: t('DMMGR.CARD.Summary.GroupFails') };
}

function contestSummary(card, viewer) {
  const scores = card.sides.map(side => side.rows.map(row => scoreOf(card, side, row)));
  const { values, winner, pending } = contestResult(scores, card.compare);
  const hiddenDc = !card.showDc && scores.flat().some(score => score.dc != null);
  const showScores = showContestScores({ isGM: viewer.isGM, hiddenDc, compare: card.compare, pending });
  const text = showScores ? t('DMMGR.ROLL.Versus', { first: values[0], second: values[1] }) : '';
  if (pending) return { text, state: 'pending', label: waitingLabel(viewer) };
  return { text, state: 'success', label: winnerLabel(card, winner) };
}

function winnerLabel(card, winner) {
  if (winner === 'tie') return t('DMMGR.CARD.Summary.Tie');
  if (winner === 'none') return t('DMMGR.CARD.Summary.NobodyWins');
  const { rows } = card.sides[winner];
  const names = rows.map(row => fromUuidSync(row.actor)?.name).filter(Boolean);
  return plural('DMMGR.CARD.Summary.Wins', rows.length, { names: whoLabel(names) });
}
