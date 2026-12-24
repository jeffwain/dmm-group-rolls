/** Everything the dialog's templates need, grouped the same way they are. */
import {
  abilities, allTools, bestOptionFor, DICE, modifierLabel, notDowned, OTHERS, proficientTools, skills, toolLabel,
} from '../catalog.js';
import { plural, t } from '../i18n.js';
import { hasAbilityChoice, parsePick } from '../rules/picks.js';
import { cardHeading, contestLead, optionsName, orParts, rollLead, whoLabel } from '../wording.js';
import { findActors, GROUP_BUTTONS, HOLDERS, orderActors, partButtons, swapSuggestion, whoCantRoll } from './actors.js';
import {
  activeSides, currentSide, draftCanHideType, draftDc, draftName, draftTakesDc, isContest, opposingActors, whyBlocked, whyModeUnavailable, whyPickUnavailable,
} from './draft.js';

const MODES = [
  { key: 'roll', label: 'DND5E.Roll' },
  { key: 'group', label: 'DMMGR.REQUEST.Mode.Group' },
  { key: 'contest', label: 'DMMGR.REQUEST.Mode.Contest' },
];

const ROLL_MODES = [
  { key: 'public', label: 'DND5E.Public', icon: 'fa-solid fa-globe' },
  { key: 'gm', label: 'CHAT.MODES.gm', icon: 'fa-solid fa-user-secret' },
  { key: 'blind', label: 'CHAT.MODES.blind', icon: 'fa-solid fa-eye-slash' },
];

const RESOLUTIONS = [
  { key: 'chat', label: 'DMMGR.REQUEST.Resolution.Chat.Label', hint: 'DMMGR.REQUEST.Resolution.Chat.Hint' },
  { key: 'npcs', label: 'COMBAT.RollNPC', hint: 'DMMGR.REQUEST.Resolution.NPCs.Hint' },
  { key: 'all', label: 'COMBAT.RollAll', hint: 'DMMGR.REQUEST.Resolution.All.Hint' },
];

const SCORING = [
  { key: 'count', label: 'DMMGR.REQUEST.Group.InTotal' },
  { key: 'points', label: 'DMMGR.REQUEST.Group.OnePer' },
];

const COMPARE = [
  { key: 'total', label: 'DMMGR.REQUEST.Contest.TotalResult' },
  { key: 'successes', label: 'DMMGR.REQUEST.Contest.TotalSuccesses' },
];

const markOn = (options, key) => options.map(option => ({ ...option, on: option.key === key }));
const markSelected = (options, key) => options.map(option => ({ ...option, selected: option.key === key }));

export function dialogView(state, { listed, pins, presets }) {
  const { draft } = state;
  return {
    contest: isContest(draft),
    group: draft.mode === 'group',
    modes: markOn(MODES, draft.mode).map(mode => ({ ...mode, unavailable: whyModeUnavailable(draft, mode.key) })),
    ...actorsView(state, listed, pins),
    ...dcView(draft),
    ...sentenceView(draft),
    ...previewView(draft),
    ...pickerView(draft),
    multiselect: state.multiselect,
    presets: presets.map(preset => ({ ...preset, on: preset.id === state.appliedPreset, confirming: preset.id === state.confirm })),
    rollModes: markOn(ROLL_MODES, draft.rollMode),
    resolutions: markOn(RESOLUTIONS, draft.resolve),
    naming: state.naming,
    defaultPresetName: draftName(draft),
    note: draft.note,
    canRequest: activeSides(draft).every(side => side.sel.length),
    blocked: whyBlocked(draft),
  };
}

/* -------------------------------------------- */
/*  Actors                                      */
/* -------------------------------------------- */

function actorsView({ draft, query, stackGroups }, listed, pins) {
  const side = currentSide(draft);
  const opposing = opposingActors(draft, side);
  const search = query.trim().toLowerCase();
  const shown = new Map(listed.filter(actor => actor.name.toLowerCase().includes(search)).map(actor => [actor.uuid, actor]));
  return {
    countLabel: plural(countKey(draft), new Set(side.sel).size),
    query,
    stackGroups,
    groupButtons: GROUP_BUTTONS,
    actorRows: orderActors([...shown.keys()], { sel: side.sel, pins }).map(uuid => actorRow(shown.get(uuid), side, { opposing, pins })),
  };
}

function countKey(draft) {
  if (!isContest(draft)) return 'DMMGR.ACTORS.Count.Selected';
  return draft.side === 0 ? 'DMMGR.ACTORS.Count.InFirstRoll' : 'DMMGR.ACTORS.Count.InSecondRoll';
}

function actorRow(actor, side, { opposing, pins }) {
  const { uuid, name, img, type } = actor;
  const on = side.sel.includes(uuid);
  return {
    uuid, name, img, on,
    pinned: pins.includes(uuid),
    opposing: opposing.has(uuid) && !on,
    mod: sideModifier(actor, side),
    notDowned: on && side.picks.some(pick => notDowned(actor, pick)),
    holder: HOLDERS[type] ?? null,
    parts: on ? partButtons(actor) : [],
  };
}

function sideModifier(actor, { picks, ability }) {
  if (picks.length === 1) return modifierLabel(actor, picks[0], ability);
  return modifierLabel(actor, bestOptionFor(actor, picks), null);
}

/* -------------------------------------------- */
/*  Sentence                                    */
/* -------------------------------------------- */

function dcView(draft) {
  const hasDc = draftDc(draft) !== null;
  const takesDc = draftTakesDc(draft);
  const includeDc = draft.includeDc && takesDc;
  return {
    dc: draft.dc,
    hasDc,
    showDc: draft.showDc,
    includeDc,
    hideDc: !includeDc,
    dcFixed: !takesDc,
    dcDim: !(hasDc && draft.showDc),
  };
}

function sentenceView(draft) {
  const side = currentSide(draft);
  return {
    lead: rollLead(optionsName(side.picks).name, draftDc(draft) !== null),
    ...sideSentence(side),
    need: draft.need,
    step: draft.step,
    points: draft.score === 'points',
    scoreOptions: markSelected(SCORING, draft.score),
    sentenceSides: isContest(draft) ? draft.sides.map((s, index) => contestLine(draft, s, index)) : [],
    compareOptions: markSelected(COMPARE, draft.compare),
    // "total successes at DC 15", "total result value above DC 15"
    compareDc: draft.compare === 'successes' ? 'DMMGR.REQUEST.Contest.AtDC' : 'DMMGR.REQUEST.Contest.AboveDC',
  };
}

function sideSentence(side) {
  const { names, kind } = optionsName(side.picks);
  return {
    swap: swapSuggestion(side),
    nameParts: orParts(names),
    kind: sentenceEnd(kind),
    hasAbility: hasAbilityChoice(side.picks),
    abilityOptions: markSelected(abilities(), side.ability),
  };
}

function sentenceEnd(kind) {
  if (!kind) return '';
  if (kind === 'dice') return t('DND5E.Roll');
  return t('DMMGR.REQUEST.Sentence.End', { text: t(kind === 'save' ? 'DND5E.SavingThrow' : 'DND5E.CHECK.Title') });
}

function contestLine(draft, side, index) {
  const names = findActors(side.sel).map(actor => actor.name);
  return {
    ...sideSentence(side),
    index,
    lead: contestLead(index),
    focused: draft.side === index,
    who: names.length ? whoLabel(names) : t('DMMGR.REQUEST.Contest.PickActors'),
    verb: plural('DMMGR.REQUEST.Contest.Rolls', Math.max(1, names.length)),
  };
}

function previewView(draft) {
  const typeHideable = draftCanHideType(draft);
  const hideType = draft.hideType && typeHideable;
  const sides = activeSides(draft);
  return {
    typeHideable,
    hideType,
    // Can't post while we're suggesting a swap, so there's nothing to preview.
    canPreview: !sides.some(swapSuggestion),
    preview: sides.map(({ picks, ability }, index) => cardHeading({
      picks, ability, hideType,
      dc: draftDc(draft),
      showDc: draft.showDc,
      lead: isContest(draft) ? contestLead(index) : null,
    })),
  };
}

/* -------------------------------------------- */
/*  Roll Picker                                 */
/* -------------------------------------------- */

function pickerView(draft) {
  const { picks, sel } = currentSide(draft);
  const actors = findActors(sel);
  const multiple = picks.length > 1;
  const picked = parsePick(picks[0]);

  const tag = kind => ({ key, label, icon }) => {
    const pick = `${kind}:${key}`;
    const on = picks.includes(pick);
    return { pick, label, icon, on, removable: multiple && on, unavailable: whyPickUnavailable(draft, actors, pick) };
  };

  const tools = proficientTools(actors);
  const isListed = key => tools.some(tool => tool.key === key);
  // The dropdown can only show one tool, so with several picks they get tags instead.
  const pickedFromMore = multiple
    ? picks.map(parsePick).filter(({ kind, key }) => kind === 'tool' && !isListed(key)).map(({ key }) => ({ key, label: toolLabel(key) }))
    : [];
  const singleTool = !multiple && picked.kind === 'tool' ? picked.key : null;

  return {
    saves: abilities().map(tag('save')),
    checks: abilities().map(tag('check')),
    skills: skills().map(tag('skill')),
    tools: [...tools, ...pickedFromMore].map(tag('tool')),
    moreTools: markSelected(allTools(), singleTool),
    moreToolOn: singleTool !== null && !isListed(singleTool),
    moreToolsUnavailable: whoCantRoll(actors, 'tool:'),
    dice: DICE.map(({ key, icon }) => tag('dice')({ key, icon, label: key })),
    diceText: draft.diceText,
    diceOn: picked.kind === 'dice' && !DICE.some(die => die.key === picked.key),
    others: OTHERS.map(({ key, icon, label }) => tag('other')({ key, icon, label: t(label) })),
  };
}
