/**
 * The GM's Request Roll dialog: pick actors on the left, a roll on the right,
 * read the request back as a sentence at the top, then post a roll request
 * card. Roll, Group Roll and Contested Roll share the same pickers.
 */
import { MODULE_ID } from './constants.js';
import { addToSelection, article, canHideType, orderActors, orParts, parsePick, togglePick, whoLabel } from './rules.js';
import {
  abilities, allTools, bestOptionFor, cardHeading, defaultAbility, DICE, DICE_ICONS, modifierLabel, optionsName, OTHERS, pickTitle,
  ROLL_MODE_OPTIONS, skills, toolLabel, toolsOf,
} from './catalog.js';
import { CARD_TYPE } from './card.js';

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

/** Actors that hold others: the icon after the name, and what clicking it ticks. */
const HOLDERS = {
  vehicle: { icon: 'fa-solid fa-sailboat', tooltip: 'Vehicle: check its crew and passengers' },
  group: { icon: 'fa-solid fa-people-group', tooltip: 'Group: check its members' },
};

/** The quick-select buttons above the actor list. */
const GROUP_BUTTONS = [
  { group: 'pinned', icon: 'fa-solid fa-star', label: 'Pinned', aria: 'Select pinned' },
  { group: 'players', icon: 'fa-solid fa-user', label: 'Players (logged in)', aria: 'Select logged-in players' },
  { group: 'party', icon: 'fa-solid fa-users', label: 'Party', aria: 'Select party' },
  { group: 'tokens', icon: 'fa-solid fa-crosshairs', label: 'Selected tokens', aria: 'Select from selected tokens' },
  { group: 'none', icon: 'fa-solid fa-xmark', label: 'Clear', aria: 'Clear selection' },
];

/** What happens once the card is posted: nobody, the NPCs, or everyone rolls straight away. */
const RESOLUTIONS = [
  { key: 'chat', label: 'Roll in chat', hint: 'Post the card; everyone rolls from it' },
  { key: 'npcs', label: 'Roll NPCs only', hint: 'Post the card and roll for actors no player owns' },
  { key: 'all', label: 'Roll all', hint: 'Post the card and roll for every actor on it' },
];

/** Below this many actors on open, the group buttons stack with their labels. */
const STACK_BELOW = 10;

/** A vehicle's crew and passengers, or a group's members. */
const membersOf = actor => {
  if (actor?.type === 'group') return actor.system.members?.map(m => m.actor).filter(Boolean) ?? [];
  if (actor?.type === 'vehicle') {
    const uuids = [...(actor.system.crew?.value ?? []), ...(actor.system.passengers?.value ?? [])];
    return uuids.map(u => fromUuidSync(u)).filter(Boolean);
  }
  return [];
};

/** The sentence ends on its kind: "Check." and "Saving Throw." take a full stop. */
const sentenceKind = kind => (kind === 'Check' || kind === 'Saving Throw' ? `${kind}.` : kind);

/** A skill or tool names its ability ("Perception (WIS)"); anything else names its kind. Several options join with "or". */
const presetName = ({ picks, ability }) => {
  if (picks.length > 1) return optionsName(picks).name;
  const { kind } = parsePick(picks[0]);
  if (kind === 'skill' || kind === 'tool') return pickTitle(picks[0], ability).replace(/ Check$/, '');
  return pickTitle(picks[0], null);
};

export class RollRequestApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: 'dmm-roll-request',
    classes: ['dmm-group-rolls', 'dmm-roll-request'],
    window: { title: 'Request Roll', icon: 'fa-solid fa-dice-d20', resizable: true },
    position: { width: 920, height: 640 },
    actions: {
      setMode: RollRequestApp.#onSetMode,
      reset: RollRequestApp.#onReset,
      pick: RollRequestApp.#onPick,
      toggleActor: RollRequestApp.#onToggleActor,
      selectMembers: RollRequestApp.#onSelectMembers,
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
      confirm: null, focus: null, appliedPreset: null, stackGroups: false, shift: false,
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
    const pins = new Set(this.#pins);
    const q = this.dmmRolls.query.trim().toLowerCase();
    const listed = this.#listedActors().filter(a => !q || a.name.toLowerCase().includes(q));
    const row = a => ({
      uuid: a.uuid, name: a.name, img: a.img, on: sel.has(a.uuid), pinned: pins.has(a.uuid),
      mod: sideModifier(a, side), holder: HOLDERS[a.type] ?? null,
    });
    const multi = side.picks.length > 1;
    // With several options picked, each picked tag gets an × to take it out.
    const tag = (pick, label, icon) => {
      const on = side.picks.includes(pick);
      return { pick, label, icon, on, removable: multi && on };
    };
    const selectedActors = side.sel.map(u => fromUuidSync(u)).filter(Boolean);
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
        index: i, lead: i === 0 ? 'Roll off' : 'vs', focused: st.side === i,
        who: names.length ? whoLabel(names) : 'Pick actors…', verb: names.length > 1 ? 'roll' : 'rolls',
        nameParts: orParts(words.names), kind: sentenceKind(words.kind), hasAbility: hasAbilityChoice(s.picks),
        abilityOptions: abilities().map(a => ({ ...a, selected: a.key === s.ability })),
      };
    }) : [];

    return {
      modes: [['roll', 'Roll'], ['group', 'Group Roll'], ['contest', 'Contested Roll']].map(([k, label]) => ({ key: k, label, on: st.mode === k })),
      contest: st.mode === 'contest', group: st.mode === 'group',
      countLabel: `${sel.size} actor${sel.size === 1 ? '' : 's'}${st.mode === 'contest' ? (st.side === 0 ? ' in first roll' : ' in second roll') : ' selected'}`,
      query: this.dmmRolls.query,
      stackGroups: this.dmmRolls.stackGroups, groupButtons: GROUP_BUTTONS,
      actorRows: (() => {
        const byUuid = new Map(listed.map(a => [a.uuid, a]));
        return orderActors([...byUuid.keys()], { sel: side.sel, pins: [...pins] }).map(u => row(byUuid.get(u)));
      })(),
      lead: `Roll ${hasDc ? 'a' : article(name)}`,
      dc: st.dc, hasDc, showDc: st.showDc, includeDc: st.includeDc, hideDc: !st.includeDc,
      nameParts: orParts(names), kind: sentenceKind(kindWord), hasAbility, dcDim: !(hasDc && st.showDc),
      abilityOptions: abilities().map(a => ({ ...a, selected: a.key === side.ability })),
      need: st.need, step: st.step, points: st.score === 'points',
      scoreOptions: [{ key: 'count', label: 'in total', selected: st.score === 'count' }, { key: 'points', label: 'one per', selected: st.score === 'points' }],
      sentenceSides,
      typeHideable, hideType: st.hideType && typeHideable,
      preview: this.#activeSides().map((s, i) => cardHeading({
        picks: s.picks, ability: s.ability, dc: this.#dc(), showDc: st.showDc, hideType: st.hideType && typeHideable,
        lead: st.mode === 'contest' ? (i === 0 ? 'Roll off' : 'vs') : null,
      })),
      // "Wins by total successes at DC 15", "Wins by total result value above DC 15".
      compareDcWord: st.compare === 'successes' ? 'at' : 'above',
      compareOptions: [{ key: 'total', label: 'total result value', selected: st.compare === 'total' }, { key: 'successes', label: 'total successes', selected: st.compare === 'successes' }],
      saves: abilities().map(a => tag(`save:${a.key}`, a.label)),
      checks: abilities().map(a => tag(`check:${a.key}`, a.label)),
      skills: skills().map(s => tag(`skill:${s.key}`, s.label)),
      tools: [...tools, ...pickedTools].map(t => tag(`tool:${t.key}`, t.label)),
      moreTools: allTools().map(t => ({ ...t, selected: !multi && kind === 'tool' && key === t.key })),
      moreToolOn: !multi && kind === 'tool' && !tools.some(t => t.key === key),
      dice: DICE.map(d => tag(`dice:${d}`, d, DICE_ICONS[d])),
      diceText: st.diceText, diceOn: kind === 'dice' && !DICE.includes(key),
      others: OTHERS.map(o => tag(`other:${o.key}`, o.label, o.icon)),
      presets, naming: this.dmmRolls.naming, defaultPresetName: this.#label(),
      rollModes: ROLL_MODE_OPTIONS.map(m => ({ ...m, on: st.rollMode === m.key })),
      resolutions: RESOLUTIONS.map(r => ({ ...r, on: st.resolve === r.key })),
      note: st.note,
      canRequest: st.mode === 'contest' ? st.sides.every(s => s.sel.length) : side.sel.length > 0,
    };
  }

  /** Preset names: "Perception (WIS) DC 15", "Wisdom Saving Throw", "Athletics (STR) vs Acrobatics (DEX)". */
  #label() {
    const st = this.dmmRolls.draft;
    if (st.mode === 'contest') return st.sides.map(s => presetName(s)).join(' vs ');
    const dc = this.#dc();
    return `${st.mode === 'group' ? 'Group ' : ''}${presetName(st.sides[0])}${dc !== null ? ` DC ${dc}` : ''}`;
  }

  /** The sides the request will post: both in a contest, else the first. */
  #activeSides() {
    const st = this.dmmRolls.draft;
    return st.mode === 'contest' ? st.sides : [st.sides[0]];
  }

  /** The DC the request carries: none when the switch is off or the field isn't a number. */
  #dc() {
    const st = this.dmmRolls.draft;
    const dc = Number.parseInt(st.dc);
    return st.includeDc && Number.isFinite(dc) ? dc : null;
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
    this.element.addEventListener('pointerdown', event => { this.dmmRolls.shift = event.shiftKey; this.#onPress(); });
    for (const type of ['keydown', 'keyup']) {
      this.element.addEventListener(type, event => { if (event.key === 'Shift') this.dmmRolls.shift = type === 'keydown'; });
    }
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
        if (this.dmmRolls.shift) this.#togglePick(`tool:${value}`);
        else this.#setPick(`tool:${value}`);
        break;
      case 'diceText': {
        st.diceText = value;
        const formula = value.trim();
        if (formula && Roll.validate(formula)) this.#setPick(`dice:${formula}`);
        else if (formula) ui.notifications.warn(`"${formula}" isn't a dice formula.`);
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

  static #onSetMode(event, target) { this.dmmRolls.draft.mode = target.dataset.mode; this.dmmRolls.draft.side = 0; this.render(); }

  static #onReset() {
    this.dmmRolls.draft = RollRequestApp.#initialState();
    this.dmmRolls.extra.clear(); this.dmmRolls.query = ''; this.dmmRolls.naming = false; this.dmmRolls.confirm = null; this.dmmRolls.appliedPreset = null;
    this.render();
  }

  /** Click picks just this roll; shift-click, or a picked tag's ×, adds or removes it as an option. */
  static #onPick(event, target) {
    const pick = target.dataset.pick;
    if (event.shiftKey || event.target.closest('[data-remove]')) this.#togglePick(pick);
    else this.#setPick(pick);
    this.render();
  }

  static #onToggleActor(event, target) {
    const uuid = target.closest('[data-uuid]').dataset.uuid;
    const side = this.#current;
    side.sel = side.sel.includes(uuid) ? side.sel.filter(u => u !== uuid) : [...side.sel, uuid];
    this.dmmRolls.appliedPreset = null;
    this.render();
  }

  /** Ticks everyone aboard a vehicle or in a group, adding them to the list if they weren't on it. */
  static #onSelectMembers(event, target) {
    const members = membersOf(fromUuidSync(target.closest('[data-uuid]').dataset.uuid));
    if (!members.length) return ui.notifications.info('Nobody is aboard or in it yet.');
    for (const a of members) this.dmmRolls.extra.add(a.uuid);
    this.#current.sel = addToSelection(this.#current.sel, members.map(a => a.uuid));
    this.dmmRolls.appliedPreset = null;
    this.render();
  }

  static async #onPin(event, target) {
    const uuid = target.closest('[data-uuid]').dataset.uuid;
    const pins = this.#pins;
    await game.user.setFlag(MODULE_ID, PINS_FLAG, pins.includes(uuid) ? pins.filter(u => u !== uuid) : [...pins, uuid]);
    this.render();
  }

  static #onSelectGroup(event, target) {
    const actors = this.#group(target.dataset.group);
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

  static #onToggleIncludeDc() { this.dmmRolls.draft.includeDc = !this.dmmRolls.draft.includeDc; this.dmmRolls.appliedPreset = null; this.render(); }
  static #onSetResolve(event, target) { this.dmmRolls.draft.resolve = target.dataset.resolve; this.render(); }
  static #onSetRollMode(event, target) { this.dmmRolls.draft.rollMode = target.dataset.rollMode; this.render(); }
  static #onFocusSide(event, target) { this.dmmRolls.draft.side = Number(target.dataset.side); this.render(); }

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
    if (sides.some(s => !s.rows.length)) return ui.notifications.warn('Pick at least one actor to roll.');
    const dc = this.#dc();
    let message;
    this.dmmRolls.sending = true;
    try {
      message = await ChatMessage.implementation.create({
        type: CARD_TYPE,
        speaker: { alias: 'Roll Request' },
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
