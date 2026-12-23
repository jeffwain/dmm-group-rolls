/**
 * The GM's Request Roll dialog: pick actors on the left, a roll on the right,
 * read the request back as a sentence at the top, then post a roll request
 * card. Roll, Group Roll and Contested Roll share the same pickers.
 */
import { MODULE_ID } from './constants.js';
import { plural, t } from './i18n.js';
import { canHideType, isFinalPick, isRestPick, orderActors, parsePick, swapForMembers, takesDc, togglePick } from './rules.js';
import {
  abilities, allTools, bestOptionFor, canRoll, cardHeading, contestLead, defaultAbility, DICE, DICE_ICONS, modifierLabel, nameWithAbility, notDowned,
  optionsName, orList, orParts, OTHERS, pickTitle, ROLL_MODE_OPTIONS, rollLead, skills, toolLabel, toolsOf, whoLabel,
} from './catalog.js';
import { CARD_TYPE } from './card.js';
import { postRestRequest, restNow } from './rests.js';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const PINS_FLAG = 'rollRequestPins';
const PRESETS_FLAG = 'rollRequestPresets';

/** picks: the options each actor may roll; usually one, several after shift-clicks. */
const freshSide = (pick, ability) => ({ picks: [pick], ability, sel: [] });

/** Presets saved before several options were possible hold one `pick`. */
const normalizeSide = ({ pick, picks, ...rest }) => ({ ...rest, picks: picks?.length ? picks : [pick] });

/** Only a single skill or tool takes a chosen ability; several options each use the actor's own. */
const hasAbilityChoice = picks => picks.length === 1 && ['skill', 'tool'].includes(parsePick(picks[0]).kind);

/** The actor list's modifier: the pick's, or the best of several options. */
const sideModifier = (actor, { picks, ability }) => (picks.length === 1
  ? modifierLabel(actor, picks[0], ability)
  : modifierLabel(actor, bestOptionFor(actor, picks), null));

/**
 * Actors that hold others. The icon after the name ticks everyone; once the
 * holder is ticked it opens into a button per part. word: the part's name
 * inside a sentence.
 */
const HOLDERS = {
  vehicle: {
    icon: 'fa-solid fa-sailboat', tooltip: 'DMMGR.ACTORS.Action.AddCrewAndPassengers',
    parts: [
      { part: 'crew', label: 'DND5E.VEHICLE.Crew.Label', word: 'DMMGR.ACTORS.Swap.Crew', icon: 'fa-solid fa-user-group' },
      { part: 'passengers', label: 'DND5E.VEHICLE.Crew.Passengers', word: 'DMMGR.ACTORS.Swap.Passengers', icon: 'fa-solid fa-suitcase' },
    ],
  },
  group: {
    icon: 'fa-solid fa-people-group', tooltip: 'DMMGR.ACTORS.Action.AddGroupMembers',
    parts: [{ part: 'members', label: 'DND5E.Group.Member.other', word: 'DMMGR.ACTORS.Swap.Members', icon: 'fa-solid fa-people-group' }],
  },
  encounter: {
    icon: 'fa-solid fa-dragon', tooltip: 'DMMGR.ACTORS.Action.AddEncounterMembers',
    parts: [{ part: 'members', label: 'DND5E.Group.Member.other', word: 'DMMGR.ACTORS.Swap.Members', icon: 'fa-solid fa-dragon' }],
  },
};

/** The quick-select buttons above the actor list. */
const GROUP_BUTTONS = [
  { group: 'pinned', icon: 'fa-solid fa-star', label: 'DMMGR.ACTORS.Selection.Pinned', aria: 'DMMGR.ACTORS.Action.SelectPinned' },
  { group: 'players', icon: 'fa-solid fa-user', label: 'DMMGR.ACTORS.Selection.Players', aria: 'DMMGR.ACTORS.Action.SelectPlayers' },
  { group: 'party', icon: 'fa-solid fa-users', label: 'DND5E.Group.TypeParty', aria: 'DMMGR.ACTORS.Action.SelectParty' },
  { group: 'tokens', icon: 'fa-solid fa-crosshairs', label: 'DMMGR.ACTORS.Selection.Tokens', aria: 'DMMGR.ACTORS.Action.SelectTokens' },
  { group: 'none', icon: 'fa-solid fa-xmark', label: 'DMMGR.ACTORS.Selection.Clear', aria: 'DMMGR.ACTORS.Action.ClearSelection' },
];

const MODES = [
  { key: 'roll', label: 'DND5E.Roll' },
  { key: 'group', label: 'DMMGR.REQUEST.Mode.Group' },
  { key: 'contest', label: 'DMMGR.REQUEST.Mode.Contest' },
];

/** What happens once the card is posted: nobody, the NPCs, or everyone rolls straight away. */
const RESOLUTIONS = [
  { key: 'chat', label: 'DMMGR.REQUEST.Resolution.Chat.Label', hint: 'DMMGR.REQUEST.Resolution.Chat.Hint' },
  { key: 'npcs', label: 'COMBAT.RollNPC', hint: 'DMMGR.REQUEST.Resolution.NPCs.Hint' },
  { key: 'all', label: 'COMBAT.RollAll', hint: 'DMMGR.REQUEST.Resolution.All.Hint' },
];

/** Below this many actors on open, the group buttons stack with their labels. */
const STACK_BELOW = 10;

/**
 * Who is in one part of a holder, each once. Groups list actors; encounters
 * and vehicles list uuids, which can point into a compendium. Those can't
 * roll from a card, so they're left out.
 */
const membersIn = (holder, part) => {
  const sys = holder.system;
  const listed = part === 'members'
    ? (sys?.members ?? []).map(m => m.actor ?? fromUuidSync(m.uuid))
    : (sys?.[part]?.value ?? []).map(u => fromUuidSync(u));
  return [...new Set(listed)].filter(a => a?.documentName === 'Actor' && !a.pack);
};

/** A ticked holder's buttons, with how many each would tick. */
const partButtons = actor => (HOLDERS[actor.type]?.parts ?? [])
  .map(p => ({ ...p, count: membersIn(actor, p.part).length }));

/** The sentence ends on its kind: "Check.", "Saving Throw." or "Roll". */
const SENTENCE_KINDS = { check: 'DND5E.CHECK.Title', save: 'DND5E.SavingThrow', dice: 'DND5E.Roll' };
const sentenceKind = kind => {
  if (!kind) return '';
  const text = t(SENTENCE_KINDS[kind]);
  return kind === 'dice' ? text : t('DMMGR.REQUEST.Sentence.End', { text });
};

/** A skill or tool names its ability ("Perception (WIS)"); anything else names its kind. Several options join with "or". */
const presetName = ({ picks, ability }) => {
  if (picks.length > 1) return optionsName(picks).name;
  const { kind } = parsePick(picks[0]);
  if (kind === 'skill' || kind === 'tool') return nameWithAbility(picks[0], ability);
  return pickTitle(picks[0], null);
};

const actorsOf = side => side.sel.map(u => fromUuidSync(u)).filter(Boolean);

/** Why these actors can't all roll the pick ("Not available for The Party"), or '' if they can. */
const unavailable = (actors, pick) => {
  const names = actors.filter(a => !canRoll(a, pick)).map(a => a.name);
  return names.length ? t('DMMGR.REQUEST.Warning.NotAvailable', { names: orList(names) }) : '';
};

/** Ticked holders that can't make one of the side's rolls. */
const stuckHolders = side => actorsOf(side).filter(a => HOLDERS[a.type] && side.picks.some(p => !canRoll(a, p)));

/**
 * "Did you want to add members, crew or passengers instead?" in pieces: what
 * could be ticked in place of the side's stuck holders. Null when none is
 * stuck or they're all empty.
 */
const swapWords = side => {
  const parts = new Map();
  for (const holder of stuckHolders(side)) {
    for (const { part, word, count } of partButtons(holder)) if (count) parts.set(t(word), part);
  }
  if (!parts.size) return null;
  // Split the sentence where its list goes, so a translation can put the list anywhere.
  const [before, after = ''] = t('DMMGR.ACTORS.Swap.Text', { parts: '\n' }).split('\n');
  const list = orParts([...parts.keys()]).map(w => ({ text: w.text, part: w.name ? parts.get(w.text) : null }));
  return [{ text: before, part: null }, ...list, { text: after, part: null }];
};

export class RollRequestApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: 'dmm-roll-request',
    classes: ['dmm-group-rolls', 'dmm-roll-request'],
    window: { title: 'EDITOR.DND5E.Inline.RequestRoll', icon: 'fa-solid fa-dice-d20', resizable: true },
    position: { width: 920, height: 640 },
    actions: {
      setMode: RollRequestApp.#onSetMode,
      reset: RollRequestApp.#onReset,
      pick: RollRequestApp.#onPick,
      toggleMultiselect: RollRequestApp.#onToggleMultiselect,
      toggleActor: RollRequestApp.#onToggleActor,
      selectMembers: RollRequestApp.#onSelectMembers,
      swapHolders: RollRequestApp.#onSwapHolders,
      pin: RollRequestApp.#onPin,
      selectGroup: RollRequestApp.#onSelectGroup,
      toggleDc: RollRequestApp.#onToggleDc,
      toggleIncludeDc: RollRequestApp.#onToggleIncludeDc,
      toggleHideType: RollRequestApp.#onToggleHideType,
      setResolve: RollRequestApp.#onSetResolve,
      setRollMode: RollRequestApp.#onSetRollMode,
      focusSide: RollRequestApp.#onFocusSide,
      startPreset: RollRequestApp.#onStartPreset,
      cancelPreset: RollRequestApp.#onCancelPreset,
      savePreset: RollRequestApp.#onSavePreset,
      applyPreset: RollRequestApp.#onApplyPreset,
      askDeletePreset: RollRequestApp.#onAskDeletePreset,
      deletePreset: RollRequestApp.#onDeletePreset,
      cancelDeletePreset: RollRequestApp.#onCancelDeletePreset,
      request: RollRequestApp.#onRequest,
    },
  };

  static PARTS = {
    body: {
      template: `modules/${MODULE_ID}/templates/roll-request.hbs`,
      scrollable: ['.dmm-roll-request-actors', '.dmm-roll-request-tags'],
    },
  };

  static open() {
    if (!game.user.isGM) return;
    const open = foundry.applications.instances.get('dmm-roll-request');
    if (open) return open.bringToFront();
    return new RollRequestApp().render(true);
  }

  constructor(options = {}) {
    super(options);
    /** Everything this dialog tracks, under one name so none of it collides with ApplicationV2's own properties. */
    this.dmmRolls = {
      draft: RollRequestApp.#initialState(), extra: new Set(), query: '', naming: false,
      confirm: null, focus: null, appliedPreset: null, stackGroups: false, shift: false, multiselect: false,
      pressed: false, renderDue: false, sending: false,
    };
  }

  static #initialState() {
    return {
      mode: 'roll', side: 0, dc: '', showDc: false, includeDc: true, hideType: false, resolve: 'chat', rollMode: 'public', note: '', diceText: '',
      need: 3, score: 'count', step: 5, compare: 'total',
      sides: [freshSide('skill:prc', 'wis'), freshSide('skill:ath', 'str')],
      seeded: false,
    };
  }

  /* ── Actors ──────────────────────────────────────────────────────────── */

  get #pins() { return game.user.getFlag(MODULE_ID, PINS_FLAG) ?? []; }
  get #presets() { return game.user.getFlag(MODULE_ID, PRESETS_FLAG) ?? []; }
  get #current() { return this.dmmRolls.draft.sides[this.dmmRolls.draft.mode === 'contest' ? this.dmmRolls.draft.side : 0]; }

  /** In a contest, the actors ticked for the other roll; nobody can be on both sides. */
  #opposing(side) {
    const st = this.dmmRolls.draft;
    return new Set(st.mode === 'contest' ? st.sides.find(s => s !== side).sel : []);
  }

  /** Pinned actors, then everyone with a token on the scene, then any added by a group button. */
  #listedActors() {
    const out = new Map();
    for (const uuid of this.#pins) { const a = fromUuidSync(uuid); if (a) out.set(a.uuid, a); }
    for (const token of canvas.scene?.tokens ?? []) { if (token.actor) out.set(token.actor.uuid, token.actor); }
    for (const uuid of this.dmmRolls.extra) { const a = fromUuidSync(uuid); if (a) out.set(a.uuid, a); }
    return [...out.values()];
  }

  /** Player characters on the scene start ticked; selected tokens win if there are any. */
  #seed() {
    if (this.dmmRolls.draft.seeded) return;
    this.dmmRolls.draft.seeded = true;
    // Decided once on open, so searching doesn't make the buttons jump.
    this.dmmRolls.stackGroups = this.#listedActors().length < STACK_BELOW;
    const controlled = canvas.tokens?.controlled.map(t => t.actor).filter(Boolean) ?? [];
    const pcs = this.#listedActors().filter(a => a.type === 'character' && a.hasPlayerOwner);
    this.dmmRolls.draft.sides[0].sel = (controlled.length ? controlled : pcs).map(a => a.uuid);
  }

  /** Untick actors that no longer exist: a preset or an open dialog can outlive them. */
  #dropMissing() {
    for (const side of this.dmmRolls.draft.sides) side.sel = side.sel.filter(u => fromUuidSync(u));
  }

  #group(kind) {
    if (kind === 'pinned') return this.#pins.map(u => fromUuidSync(u)).filter(Boolean);
    if (kind === 'players') return game.users.filter(u => u.active && !u.isGM && u.character).map(u => u.character);
    if (kind === 'party') return game.actors.party?.system.members.map(m => m.actor).filter(Boolean) ?? [];
    if (kind === 'tokens') return canvas.tokens?.controlled.map(t => t.actor).filter(Boolean) ?? [];
    return [];
  }

  /* ── Context ─────────────────────────────────────────────────────────── */

  async _prepareContext() {
    this.#seed();
    this.#dropMissing();
    const st = this.dmmRolls.draft;
    const side = this.#current;
    const sel = new Set(side.sel);
    const opposing = this.#opposing(side);
    const pins = new Set(this.#pins);
    const q = this.dmmRolls.query.trim().toLowerCase();
    const listed = this.#listedActors().filter(a => !q || a.name.toLowerCase().includes(q));
    const row = a => ({
      uuid: a.uuid, name: a.name, img: a.img, on: sel.has(a.uuid), pinned: pins.has(a.uuid),
      mod: sideModifier(a, side), holder: HOLDERS[a.type] ?? null,
      opposing: opposing.has(a.uuid) && !sel.has(a.uuid),
      notDowned: sel.has(a.uuid) && side.picks.some(p => notDowned(a, p)),
      parts: sel.has(a.uuid) ? partButtons(a) : [],
    });
    const multi = side.picks.length > 1;
    const selectedActors = actorsOf(side);
    // With several options picked, each picked tag gets an × to take it out.
    const tag = (pick, label, icon) => {
      const on = side.picks.includes(pick);
      return { pick, label, icon, on, removable: multi && on, unavailable: this.#unavailable(selectedActors, pick) };
    };
    const tools = toolsOf(selectedActors);
    // Tools picked from "More tools…" alongside other options show as tags too.
    const pickedTools = multi ? side.picks.map(p => parsePick(p)).filter(p => p.kind === 'tool' && !tools.some(t => t.key === p.key))
      .map(p => ({ key: p.key, label: toolLabel(p.key) })) : [];
    const { kind, key } = parsePick(side.picks[0]);
    const hasAbility = hasAbilityChoice(side.picks);
    const hasDc = this.#dc() !== null;
    const { name, names, kind: kindWord } = optionsName(side.picks);
    const typeHideable = this.#activeSides().every(s => canHideType(s.picks));
    const presets = this.#presets.map(p => ({ ...p, on: p.id === this.dmmRolls.appliedPreset, confirming: this.dmmRolls.confirm === p.id }));
    const sentenceSides = st.mode === 'contest' ? st.sides.map((s, i) => {
      const names = s.sel.map(u => fromUuidSync(u)?.name).filter(Boolean);
      const words = optionsName(s.picks);
      return {
        swap: swapWords(s),
        index: i, lead: contestLead(i), focused: st.side === i,
        who: names.length ? whoLabel(names) : t('DMMGR.REQUEST.Contest.PickActors'), verb: plural('DMMGR.REQUEST.Contest.Rolls', Math.max(1, names.length)),
        nameParts: orParts(words.names), kind: sentenceKind(words.kind), hasAbility: hasAbilityChoice(s.picks),
        abilityOptions: abilities().map(a => ({ ...a, selected: a.key === s.ability })),
      };
    }) : [];

    return {
      modes: MODES.map(m => ({ ...m, on: st.mode === m.key, unavailable: this.#modeUnavailable(m.key) })),
      contest: st.mode === 'contest', group: st.mode === 'group',
      countLabel: plural(st.mode !== 'contest' ? 'DMMGR.ACTORS.Count.Selected' : (st.side === 0 ? 'DMMGR.ACTORS.Count.InFirstRoll' : 'DMMGR.ACTORS.Count.InSecondRoll'), sel.size),
      query: this.dmmRolls.query,
      stackGroups: this.dmmRolls.stackGroups, groupButtons: GROUP_BUTTONS,
      actorRows: (() => {
        const byUuid = new Map(listed.map(a => [a.uuid, a]));
        return orderActors([...byUuid.keys()], { sel: side.sel, pins: [...pins] }).map(u => row(byUuid.get(u)));
      })(),
      lead: rollLead(name, hasDc),
      dc: st.dc, hasDc, showDc: st.showDc, includeDc: st.includeDc && this.#takesDc, hideDc: !st.includeDc || !this.#takesDc, dcFixed: !this.#takesDc,
      nameParts: orParts(names), kind: sentenceKind(kindWord), hasAbility, dcDim: !(hasDc && st.showDc),
      abilityOptions: abilities().map(a => ({ ...a, selected: a.key === side.ability })),
      need: st.need, step: st.step, points: st.score === 'points',
      scoreOptions: [{ key: 'count', label: 'DMMGR.REQUEST.Group.InTotal', selected: st.score === 'count' }, { key: 'points', label: 'DMMGR.REQUEST.Group.OnePer', selected: st.score === 'points' }],
      sentenceSides,
      swap: swapWords(st.sides[0]),
      // The card can't be posted while a swap is offered, so there's nothing to preview.
      canPreview: !this.#activeSides().some(swapWords),
      multiselect: this.dmmRolls.multiselect,
      typeHideable, hideType: st.hideType && typeHideable,
      preview: this.#activeSides().map((s, i) => cardHeading({
        picks: s.picks, ability: s.ability, dc: this.#dc(), showDc: st.showDc, hideType: st.hideType && typeHideable,
        lead: st.mode === 'contest' ? contestLead(i) : null,
      })),
      // "Wins by total successes at DC 15", "Wins by total result value above DC 15".
      compareDc: st.compare === 'successes' ? 'DMMGR.REQUEST.Contest.AtDC' : 'DMMGR.REQUEST.Contest.AboveDC',
      compareOptions: [{ key: 'total', label: 'DMMGR.REQUEST.Contest.TotalResult', selected: st.compare === 'total' }, { key: 'successes', label: 'DMMGR.REQUEST.Contest.TotalSuccesses', selected: st.compare === 'successes' }],
      saves: abilities().map(a => tag(`save:${a.key}`, a.label)),
      checks: abilities().map(a => tag(`check:${a.key}`, a.label)),
      skills: skills().map(s => tag(`skill:${s.key}`, s.label)),
      tools: [...tools, ...pickedTools].map(t => tag(`tool:${t.key}`, t.label)),
      moreTools: allTools().map(t => ({ ...t, selected: !multi && kind === 'tool' && key === t.key })),
      // Any tool will do: whether an actor can roll one doesn't depend on which.
      moreToolsUnavailable: unavailable(selectedActors, 'tool:'),
      moreToolOn: !multi && kind === 'tool' && !tools.some(t => t.key === key),
      dice: DICE.map(d => tag(`dice:${d}`, d, DICE_ICONS[d])),
      diceText: st.diceText, diceOn: kind === 'dice' && !DICE.includes(key),
      others: OTHERS.map(o => tag(`other:${o.key}`, t(o.label), o.icon)),
      presets, naming: this.dmmRolls.naming, defaultPresetName: this.#label(),
      rollModes: ROLL_MODE_OPTIONS.map(m => ({ ...m, on: st.rollMode === m.key })),
      resolutions: RESOLUTIONS.map(r => ({ ...r, on: st.resolve === r.key })),
      note: st.note,
      canRequest: st.mode === 'contest' ? st.sides.every(s => s.sel.length) : side.sel.length > 0,
      blocked: this.#blocked(),
    };
  }

  /** Preset names: "Perception (WIS) DC 15", "Wisdom Saving Throw", "Athletics (STR) vs Acrobatics (DEX)". */
  #label() {
    const st = this.dmmRolls.draft;
    if (st.mode === 'contest') return t('DMMGR.ROLL.Versus', { first: presetName(st.sides[0]), second: presetName(st.sides[1]) });
    const dc = this.#dc();
    let name = presetName(st.sides[0]);
    if (st.mode === 'group') name = t('DMMGR.PRESET.Name.Group', { name });
    return dc === null ? name : t('DMMGR.PRESET.Name.WithDC', { name, dc });
  }

  /** The sides the request will post: both in a contest, else the first. */
  #activeSides() {
    const st = this.dmmRolls.draft;
    return st.mode === 'contest' ? st.sides : [st.sides[0]];
  }

  /**
   * Why this pick can't be made here, or ''. Rests and death saves are each
   * actor's own: nothing to add up for a group or compare in a contest.
   */
  #unavailable(actors, pick) {
    if (this.dmmRolls.draft.mode !== 'roll' && isFinalPick(pick)) return t('DMMGR.REQUEST.Warning.StandardOnly');
    return unavailable(actors, pick);
  }

  /** Why the dialog can't switch to this mode, or ''. The mode it's in stays available. */
  #modeUnavailable(mode) {
    const st = this.dmmRolls.draft;
    return mode !== 'roll' && mode !== st.mode && st.sides[0].picks.some(isFinalPick) ? t('DMMGR.REQUEST.Warning.StandardOnly') : '';
  }

  /** Why the request can't be posted: a picked roll its actors can't make, from a preset or ticked since. */
  #blocked() {
    for (const side of this.#activeSides()) {
      const actors = actorsOf(side);
      for (const pick of side.picks) {
        const reason = this.#unavailable(actors, pick);
        if (reason) return t('DMMGR.REQUEST.Warning.Blocked', { roll: pickTitle(pick, null), reason });
      }
    }
    return '';
  }

  get #takesDc() { return this.#activeSides().every(s => takesDc(s.picks)); }

  /** The DC the request carries: none when the roll takes none, the switch is off or the field isn't a number. */
  #dc() {
    const st = this.dmmRolls.draft;
    const dc = Number.parseInt(st.dc);
    return st.includeDc && this.#takesDc && Number.isFinite(dc) ? dc : null;
  }

  /* ── Rendering ───────────────────────────────────────────────────────── */

  async _preRender(context, options) {
    await super._preRender(context, options);
    const el = this.element?.querySelector(':focus');
    this.dmmRolls.focus = el?.name ? { name: el.name, start: el.selectionStart, end: el.selectionEnd } : null;
  }

  _onRender(context, options) {
    super._onRender(context, options);
    const root = this.element;
    if (this.dmmRolls.focus) {
      const el = root.querySelector(`[name="${this.dmmRolls.focus.name}"]`);
      el?.focus({ preventScroll: true });
      if (el?.setSelectionRange && this.dmmRolls.focus.start != null) el.setSelectionRange(this.dmmRolls.focus.start, this.dmmRolls.focus.end);
    }
    root.querySelector('[name="presetName"]')?.focus();
  }

  /** The window element outlives re-renders, so its listeners go on once. */
  _onFirstRender(context, options) {
    super._onFirstRender(context, options);
    this.element.addEventListener('input', event => this.#onInput(event));
    this.element.addEventListener('change', event => this.#onChange(event));
    this.element.addEventListener('keydown', event => this.#onKeyDown(event));
    // A select's change event carries no modifier keys, so note Shift as it's
    // pressed, or held while the "More tools…" list is opened.
    this.element.addEventListener('pointerdown', event => { this.#setShift(event.shiftKey); this.#onPress(); });
    // On the window, so the multiselect button lights up wherever the focus is.
    this.#keys = new AbortController();
    const { signal } = this.#keys;
    for (const type of ['keydown', 'keyup']) {
      window.addEventListener(type, event => { if (event.key === 'Shift') this.#setShift(type === 'keydown'); }, { signal, capture: true });
    }
    // Switching away with Shift held never sends its keyup.
    window.addEventListener('blur', () => this.#setShift(false), { signal });
  }

  _onClose(options) {
    super._onClose(options);
    this.#keys?.abort();
  }

  /** Stops the window's key listeners when the dialog closes. */
  #keys = null;

  /** A class rather than a render, which would replace what's about to be clicked. */
  #setShift(held) {
    this.dmmRolls.shift = held;
    this.element?.classList.toggle('is-shift-held', held);
  }

  /**
   * Pressing a button blurs the field being typed in, and that field's change
   * re-renders the dialog. Doing so mid-press would replace the button and
   * lose the click, so the render waits until the press is over.
   */
  #onPress() {
    this.dmmRolls.pressed = true;
    const release = () => {
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
      // After the click that follows the release.
      setTimeout(() => this.#endPress(), 0);
    };
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
  }

  #endPress() {
    this.dmmRolls.pressed = false;
    if (!this.dmmRolls.renderDue) return;
    this.dmmRolls.renderDue = false;
    this.render();
  }

  #onInput(event) {
    const { name, value } = event.target;
    if (name === 'query') { this.dmmRolls.query = value; this.render(); }
  }

  #onChange(event) {
    const { name, value } = event.target;
    const st = this.dmmRolls.draft;
    const side = this.#current;
    const sideIndex = Number(event.target.dataset.side);
    switch (name) {
      case 'dc': st.dc = value.trim(); break;
      case 'ability': (Number.isInteger(sideIndex) && st.mode === 'contest' ? st.sides[sideIndex] : side).ability = value; break;
      case 'need': st.need = Math.max(0, Number.parseInt(value) || 0); break;
      case 'step': st.step = Math.max(1, Number.parseInt(value) || 1); break;
      case 'score': st.score = value; break;
      case 'compare': st.compare = value; break;
      case 'note': st.note = value; return;
      case 'moreTool':
        if (!value) break;
        if (this.dmmRolls.shift || this.dmmRolls.multiselect) this.#togglePick(`tool:${value}`);
        else this.#setPick(`tool:${value}`);
        break;
      case 'diceText': {
        st.diceText = value;
        const formula = value.trim();
        if (formula && Roll.validate(formula)) this.#setPick(`dice:${formula}`);
        else if (formula) ui.notifications.warn(t('DMMGR.REQUEST.Warning.InvalidFormula', { formula }));
        break;
      }
      default: return;
    }
    this.dmmRolls.appliedPreset = null;
    // A select's own change is never a blur, and its list can swallow the pointerup.
    if (this.dmmRolls.pressed && event.target.tagName !== 'SELECT') { this.dmmRolls.renderDue = true; return; }
    this.dmmRolls.renderDue = false;
    this.render();
  }

  #onKeyDown(event) {
    // A new key means any press is over; a select's list can swallow the pointerup.
    // A repeat doesn't: Shift repeats while it's held for a shift-click.
    if (!event.repeat) this.#endPress();
    if (event.target.name !== 'presetName') return;
    if (event.key === 'Enter') { event.preventDefault(); this.#savePreset(event.target.value); }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); this.dmmRolls.naming = false; this.render(); }
  }

  #setPick(pick) {
    const side = this.#current;
    side.picks = [pick];
    side.ability = defaultAbility(pick) ?? side.ability;
    // In a contest, picking the first roll moves on to the second.
    if (this.dmmRolls.draft.mode === 'contest' && this.dmmRolls.draft.side === 0) this.dmmRolls.draft.side = 1;
    this.dmmRolls.appliedPreset = null;
  }

  /** Shift-click: add an option or take one out. Stays on the same contest side, since more may follow. */
  #togglePick(pick) {
    const side = this.#current;
    const before = side.picks;
    side.picks = togglePick(before, pick);
    // Back to one option: its default ability, as a plain click would give.
    if (side.picks.length === 1 && side.picks[0] !== before[0]) side.ability = defaultAbility(side.picks[0]) ?? side.ability;
    this.dmmRolls.appliedPreset = null;
  }

  /* ── Actions ─────────────────────────────────────────────────────────── */

  static #onSetMode(event, target) {
    const { mode } = target.dataset;
    if (this.#modeUnavailable(mode)) return;
    this.dmmRolls.draft.mode = mode;
    this.dmmRolls.draft.side = 0;
    this.render();
  }

  static #onReset() {
    this.dmmRolls.draft = RollRequestApp.#initialState();
    this.dmmRolls.extra.clear(); this.dmmRolls.query = ''; this.dmmRolls.naming = false; this.dmmRolls.confirm = null; this.dmmRolls.appliedPreset = null;
    this.dmmRolls.multiselect = false;
    this.render();
  }

  /** Click picks just this roll; shift-click, multiselect or a picked tag's × adds or removes it as an option. */
  static #onPick(event, target) {
    const pick = target.dataset.pick;
    const toggle = event.shiftKey || this.dmmRolls.multiselect || !!event.target.closest('[data-remove]');
    const side = this.#current;
    // An option already picked can still be taken out.
    const removing = toggle && side.picks.includes(pick);
    if (!removing && this.#unavailable(actorsOf(side), pick)) return;
    if (toggle) this.#togglePick(pick);
    else this.#setPick(pick);
    this.render();
  }

  static #onToggleMultiselect() { this.dmmRolls.multiselect = !this.dmmRolls.multiselect; this.render(); }

  static #onToggleActor(event, target) {
    const uuid = target.closest('[data-uuid]').dataset.uuid;
    const side = this.#current;
    side.sel = side.sel.includes(uuid) ? side.sel.filter(u => u !== uuid) : [...side.sel, uuid];
    this.dmmRolls.appliedPreset = null;
    this.render();
  }

  /**
   * Ticks a holder's members in its place, adding them to the list if they
   * weren't on it: one part from its button, everyone from the icon.
   */
  static #onSelectMembers(event, target) {
    const holder = fromUuidSync(target.closest('[data-uuid]').dataset.uuid);
    if (!holder) return;
    const parts = target.dataset.part ? [target.dataset.part] : HOLDERS[holder.type].parts.map(p => p.part);
    this.#swap(this.#current, holder, parts);
    this.render();
  }

  /** From the sentence: swap every ticked holder that can't roll and has someone in this part. */
  static #onSwapHolders(event, target) {
    const side = this.dmmRolls.draft.sides[Number(target.dataset.side)];
    for (const holder of stuckHolders(side)) this.#swap(side, holder, [target.dataset.part]);
    this.render();
  }

  /** Tick a holder's members in its place, or say why there's nobody to tick. */
  #swap(side, holder, parts) {
    const everyone = parts.flatMap(p => membersIn(holder, p));
    if (!everyone.length) return ui.notifications.info(t('DMMGR.ACTORS.Warning.NoMembers', { name: holder.name }));
    const opposing = this.#opposing(side);
    const members = everyone.filter(a => !opposing.has(a.uuid));
    if (!members.length) return ui.notifications.info(t('DMMGR.ACTORS.Warning.AllOpposing', { name: holder.name }));
    for (const a of members) this.dmmRolls.extra.add(a.uuid);
    side.sel = swapForMembers(side.sel, holder.uuid, members.map(a => a.uuid));
    this.dmmRolls.appliedPreset = null;
  }

  static async #onPin(event, target) {
    const uuid = target.closest('[data-uuid]').dataset.uuid;
    const pins = this.#pins;
    await game.user.setFlag(MODULE_ID, PINS_FLAG, pins.includes(uuid) ? pins.filter(u => u !== uuid) : [...pins, uuid]);
    this.render();
  }

  static #onSelectGroup(event, target) {
    const opposing = this.#opposing(this.#current);
    const actors = this.#group(target.dataset.group).filter(a => !opposing.has(a.uuid));
    for (const a of actors) this.dmmRolls.extra.add(a.uuid);
    this.#current.sel = actors.map(a => a.uuid);
    this.dmmRolls.appliedPreset = null;
    this.render();
  }

  static #onToggleDc() { this.dmmRolls.draft.showDc = !this.dmmRolls.draft.showDc; this.render(); }
  /** Does nothing while the roll can't hide its type; the switch shows as unavailable. */
  static #onToggleHideType() {
    if (!this.#activeSides().every(s => canHideType(s.picks))) return;
    this.dmmRolls.draft.hideType = !this.dmmRolls.draft.hideType;
    this.dmmRolls.appliedPreset = null;
    this.render();
  }

  /** Does nothing while the roll takes no DC; the choice is kept for the next roll that does. */
  static #onToggleIncludeDc() {
    if (!this.#takesDc) return;
    this.dmmRolls.draft.includeDc = !this.dmmRolls.draft.includeDc;
    this.dmmRolls.appliedPreset = null;
    this.render();
  }
  static #onSetResolve(event, target) { this.dmmRolls.draft.resolve = target.dataset.resolve; this.render(); }
  static #onSetRollMode(event, target) { this.dmmRolls.draft.rollMode = target.dataset.rollMode; this.render(); }
  /** Anywhere on a contest line; its ability list keeps its own clicks, since a render would close it. */
  static #onFocusSide(event, target) {
    const side = Number(target.dataset.side);
    if (event.target.closest('select') || this.dmmRolls.draft.side === side) return;
    this.dmmRolls.draft.side = side;
    this.render();
  }

  /* ── Presets ─────────────────────────────────────────────────────────── */

  static #onStartPreset() { this.dmmRolls.naming = true; this.render(); }
  static #onCancelPreset() { this.dmmRolls.naming = false; this.render(); }
  static #onSavePreset() { this.#savePreset(this.element.querySelector('[name="presetName"]')?.value); }

  async #savePreset(name) {
    const { seeded, ...snapshot } = foundry.utils.deepClone(this.dmmRolls.draft);
    const id = foundry.utils.randomID();
    const label = String(name ?? '').trim() || this.#label();
    await game.user.setFlag(MODULE_ID, PRESETS_FLAG, [...this.#presets, { id, label, snapshot }]);
    this.dmmRolls.naming = false;
    this.dmmRolls.appliedPreset = id;
    this.render();
  }

  static #onApplyPreset(event, target) {
    const preset = this.#presets.find(p => p.id === target.dataset.preset);
    if (!preset) return;
    this.dmmRolls.draft = { ...RollRequestApp.#initialState(), ...foundry.utils.deepClone(preset.snapshot), seeded: true };
    this.dmmRolls.draft.sides = this.dmmRolls.draft.sides.map(normalizeSide);
    for (const s of this.dmmRolls.draft.sides) for (const u of s.sel) this.dmmRolls.extra.add(u);
    this.dmmRolls.appliedPreset = preset.id;
    this.dmmRolls.confirm = null;
    this.render();
  }

  static #onAskDeletePreset(event, target) { this.dmmRolls.confirm = target.dataset.preset; this.render(); }
  static #onCancelDeletePreset() { this.dmmRolls.confirm = null; this.render(); }
  static async #onDeletePreset(event, target) {
    await game.user.setFlag(MODULE_ID, PRESETS_FLAG, this.#presets.filter(p => p.id !== target.dataset.preset));
    this.dmmRolls.confirm = null;
    this.render();
  }

  /* ── Request ─────────────────────────────────────────────────────────── */

  /** Rests are dnd5e's to run: its request card, and its dialogs for any rested straight away. */
  async #requestRest(type, actors) {
    const { resolve, note } = this.dmmRolls.draft;
    let message;
    this.dmmRolls.sending = true;
    try { message = await postRestRequest(actors, type, note.trim()); } finally { this.dmmRolls.sending = false; }
    if (!message) return;
    this.close();
    if (resolve !== 'chat') await restNow(message, actors.filter(a => resolve === 'all' || !a.hasPlayerOwner));
  }

  static async #onRequest() {
    if (this.dmmRolls.sending) return;
    this.#dropMissing();
    const st = this.dmmRolls.draft;
    const sides = (st.mode === 'contest' ? st.sides : [st.sides[0]]).map(s => ({
      pick: s.picks[0],
      picks: s.picks,
      ability: hasAbilityChoice(s.picks) ? s.ability : null,
      rows: s.sel.map(actor => ({ actor })),
    }));
    if (sides.some(s => !s.rows.length)) return ui.notifications.warn(t('DMMGR.REQUEST.Warning.NoActors'));
    const blocked = this.#blocked();
    if (blocked) return ui.notifications.warn(blocked);
    if (isRestPick(sides[0].pick)) return this.#requestRest(parsePick(sides[0].pick).key, actorsOf(st.sides[0]));
    const dc = this.#dc();
    let message;
    this.dmmRolls.sending = true;
    try {
      message = await ChatMessage.implementation.create({
        type: CARD_TYPE,
        speaker: { alias: t('EDITOR.DND5E.Inline.RollRequest') },
        system: {
          mode: st.mode, rollMode: st.rollMode, dc, showDc: dc !== null && st.showDc,
          hideType: st.hideType && sides.every(s => canHideType(s.picks)),
          note: st.note.trim(), need: st.need, score: st.score, step: st.step, compare: st.compare, sides,
        },
      });
    } finally { this.dmmRolls.sending = false; }
    // Another module can stop the message; keep the dialog so nothing is lost.
    if (!message) return;
    // Close first: the rolls wait on their dice, and an open dialog invites a second card.
    this.close();
    if (st.resolve !== 'chat') await message.system.dmmRollUnowned({ all: st.resolve === 'all' });
  }
}
