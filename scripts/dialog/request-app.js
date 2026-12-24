import { CARD_TYPE, MODULE_ID } from '../constants.js';
import { t } from '../i18n.js';
import { postRestRequest, restNow } from '../rests.js';
import { isRestPick, parsePick } from '../rules/picks.js';
import { actorsInGroup, findActors, HOLDERS, listedActors, membersIn, selectedTokenActors, stuckHolders, swapForMembers } from './actors.js';
import {
  activeSides, cardDataFrom, currentSide, draftCanHideType, draftFromPreset, draftName, draftTakesDc, newDraft, opposingActors, setPick, toggleOption,
  whyBlocked, whyModeUnavailable, whyPickUnavailable,
} from './draft.js';
import { dialogView } from './view.js';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const APP_ID = 'dmm-roll-request';
const PINS_FLAG = 'rollRequestPins';
const PRESETS_FLAG = 'rollRequestPresets';
const TEMPLATES = `modules/${MODULE_ID}/templates`;

/** With fewer actors than this there's room to show the group buttons with labels. */
const STACK_BELOW = 10;

export class RollRequestApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: APP_ID,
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
      template: `${TEMPLATES}/roll-request.hbs`,
      templates: ['actors', 'sentence', 'picker'].map(name => `${TEMPLATES}/roll-request/${name}.hbs`),
      scrollable: ['.dmm-roll-request-actors', '.dmm-roll-request-tags'],
    },
  };

  static open() {
    if (!game.user.isGM) return;
    const open = foundry.applications.instances.get(APP_ID);
    if (open) return open.bringToFront();
    return new RollRequestApp().render(true);
  }

  /** One object so that nothing collides with ApplicationV2's own properties. */
  dmmRolls = {
    draft: newDraft(),
    /** Actors added to the list that aren't pinned or on the scene. */
    extra: new Set(),
    query: '',
    stackGroups: false,
    multiselect: false,
    shift: false,
    naming: false,
    /** Preset we're asking to delete. */
    confirm: null,
    appliedPreset: null,
    focus: null,
    pressed: false,
    renderDue: false,
    sending: false,
  };

  /** Aborts the window's key listeners. */
  #keys = null;

  get #draft() { return this.dmmRolls.draft; }
  get #pins() { return game.user.getFlag(MODULE_ID, PINS_FLAG) ?? []; }
  get #presets() { return game.user.getFlag(MODULE_ID, PRESETS_FLAG) ?? []; }
  get #listed() { return listedActors(this.#pins, this.dmmRolls.extra); }

  /** For changes that make the draft different from the preset it came from. */
  #renderEdited() {
    this.dmmRolls.appliedPreset = null;
    this.render();
  }

  /* -------------------------------------------- */
  /*  Rendering                                   */
  /* -------------------------------------------- */

  async _prepareContext() {
    this.#selectStartingActors();
    this.#dropDeletedActors();
    return dialogView(this.dmmRolls, { listed: this.#listed, pins: this.#pins, presets: this.#presets });
  }

  #selectStartingActors() {
    if (this.#draft.seeded) return;
    this.#draft.seeded = true;
    // Only check on open so the buttons don't jump around while searching.
    this.dmmRolls.stackGroups = this.#listed.length < STACK_BELOW;
    const tokens = selectedTokenActors();
    const characters = this.#listed.filter(actor => actor.type === 'character' && actor.hasPlayerOwner);
    this.#draft.sides[0].sel = (tokens.length ? tokens : characters).map(actor => actor.uuid);
  }

  #dropDeletedActors() {
    for (const side of this.#draft.sides) side.sel = side.sel.filter(uuid => fromUuidSync(uuid));
  }

  async _preRender(context, options) {
    await super._preRender(context, options);
    const field = this.element?.querySelector(':focus');
    this.dmmRolls.focus = field?.name ? { name: field.name, start: field.selectionStart, end: field.selectionEnd } : null;
  }

  _onRender(context, options) {
    super._onRender(context, options);
    this.#restoreFocus();
    this.element.querySelector('[name="presetName"]')?.focus();
  }

  #restoreFocus() {
    const { focus } = this.dmmRolls;
    if (!focus) return;
    const field = this.element.querySelector(`[name="${focus.name}"]`);
    field?.focus({ preventScroll: true });
    if (field?.setSelectionRange && focus.start != null) field.setSelectionRange(focus.start, focus.end);
  }

  _onFirstRender(context, options) {
    super._onFirstRender(context, options);
    this.element.addEventListener('input', event => this.#onInput(event));
    this.element.addEventListener('change', event => this.#onChange(event));
    this.element.addEventListener('keydown', event => this.#onKeyDown(event));
    this.element.addEventListener('pointerdown', event => {
      // Dropdowns don't say if Shift was held when they change, so save it here.
      this.#setShift(event.shiftKey);
      this.#onPress();
    });

    this.#keys = new AbortController();
    const { signal } = this.#keys;
    for (const type of ['keydown', 'keyup']) {
      window.addEventListener(type, event => { if (event.key === 'Shift') this.#setShift(type === 'keydown'); }, { signal, capture: true });
    }
    // Alt-tabbing with Shift held never sends a keyup.
    window.addEventListener('blur', () => this.#setShift(false), { signal });
  }

  _onClose(options) {
    super._onClose(options);
    this.#keys?.abort();
  }

  /** Uses a class since re-rendering would replace whatever's about to be clicked. */
  #setShift(held) {
    this.dmmRolls.shift = held;
    this.element?.classList.toggle('is-shift-held', held);
  }

  /** Clicking away from a field re-renders, which eats the click. Wait for the release. */
  #onPress() {
    this.dmmRolls.pressed = true;
    const release = () => {
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
      // The click comes after pointerup.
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

  /* -------------------------------------------- */
  /*  Fields                                      */
  /* -------------------------------------------- */

  #onInput({ target }) {
    if (target.name !== 'query') return;
    this.dmmRolls.query = target.value;
    this.render();
  }

  #onChange({ target }) {
    if (!this.#updateField(target)) return;
    this.dmmRolls.appliedPreset = null;
    // Dropdowns can swallow the pointerup, so they never wait for it.
    if (this.dmmRolls.pressed && target.tagName !== 'SELECT') {
      this.dmmRolls.renderDue = true;
      return;
    }
    this.dmmRolls.renderDue = false;
    this.render();
  }

  /** Returns whether we need to render. */
  #updateField({ name, value, dataset }) {
    const draft = this.#draft;
    switch (name) {
      case 'dc': draft.dc = value.trim(); return true;
      case 'need': draft.need = Math.max(0, Number.parseInt(value) || 0); return true;
      case 'step': draft.step = Math.max(1, Number.parseInt(value) || 1); return true;
      case 'score': draft.score = value; return true;
      case 'compare': draft.compare = value; return true;
      // In a contest, each line has its own ability.
      case 'ability': (draft.sides[dataset.side] ?? currentSide(draft)).ability = value; return true;
      case 'moreTool': this.#pickTool(value); return true;
      case 'diceText': this.#pickFormula(value); return true;
      case 'note': draft.note = value; return false;
      default: return false;
    }
  }

  #pickTool(key) {
    if (!key) return;
    if (this.dmmRolls.shift || this.dmmRolls.multiselect) toggleOption(this.#draft, `tool:${key}`);
    else setPick(this.#draft, `tool:${key}`);
  }

  #pickFormula(text) {
    this.#draft.diceText = text;
    const formula = text.trim();
    if (!formula) return;
    if (Roll.validate(formula)) setPick(this.#draft, `dice:${formula}`);
    else ui.notifications.warn(t('DMMGR.REQUEST.Warning.InvalidFormula', { formula }));
  }

  #onKeyDown(event) {
    // Backup for when a dropdown swallows the pointerup. Holding Shift repeats, so ignore repeats.
    if (!event.repeat) this.#endPress();
    if (event.target.name !== 'presetName') return;
    if (event.key === 'Enter') {
      event.preventDefault();
      this.#savePreset(event.target.value);
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.#setNaming(false);
    }
  }

  /* -------------------------------------------- */
  /*  Roll Options                                */
  /* -------------------------------------------- */

  static #onSetMode(event, target) {
    const { mode } = target.dataset;
    if (whyModeUnavailable(this.#draft, mode)) return;
    this.#draft.mode = mode;
    this.#draft.side = 0;
    this.render();
  }

  static #onPick(event, target) {
    const { pick } = target.dataset;
    const side = currentSide(this.#draft);
    const toggle = event.shiftKey || this.dmmRolls.multiselect || !!event.target.closest('[data-remove]');
    // They can still remove one that's unavailable.
    const removing = toggle && side.picks.includes(pick);
    if (!removing && whyPickUnavailable(this.#draft, findActors(side.sel), pick)) return;
    if (toggle) toggleOption(this.#draft, pick);
    else setPick(this.#draft, pick);
    this.#renderEdited();
  }

  static #onToggleMultiselect() {
    this.dmmRolls.multiselect = !this.dmmRolls.multiselect;
    this.render();
  }

  static #onToggleDc() {
    this.#draft.showDc = !this.#draft.showDc;
    this.render();
  }

  static #onToggleIncludeDc() {
    if (!draftTakesDc(this.#draft)) return;
    this.#draft.includeDc = !this.#draft.includeDc;
    this.#renderEdited();
  }

  static #onToggleHideType() {
    if (!draftCanHideType(this.#draft)) return;
    this.#draft.hideType = !this.#draft.hideType;
    this.#renderEdited();
  }

  static #onSetResolve(event, target) {
    this.#draft.resolve = target.dataset.resolve;
    this.render();
  }

  static #onSetRollMode(event, target) {
    this.#draft.rollMode = target.dataset.rollMode;
    this.render();
  }

  static #onFocusSide(event, target) {
    const side = Number(target.dataset.side);
    // Rendering would close the dropdown.
    if (event.target.closest('select') || this.#draft.side === side) return;
    this.#draft.side = side;
    this.render();
  }

  static #onReset() {
    this.dmmRolls.extra.clear();
    Object.assign(this.dmmRolls, { draft: newDraft(), query: '', naming: false, confirm: null, multiselect: false });
    this.#renderEdited();
  }

  /* -------------------------------------------- */
  /*  Actors                                      */
  /* -------------------------------------------- */

  static #onToggleActor(event, target) {
    const { uuid } = target.closest('[data-uuid]').dataset;
    const side = currentSide(this.#draft);
    side.sel = side.sel.includes(uuid) ? side.sel.filter(u => u !== uuid) : [...side.sel, uuid];
    this.#renderEdited();
  }

  static #onSelectGroup(event, target) {
    const side = currentSide(this.#draft);
    const opposing = opposingActors(this.#draft, side);
    const uuids = actorsInGroup(target.dataset.group, this.#pins).map(actor => actor.uuid).filter(uuid => !opposing.has(uuid));
    this.#addToList(uuids);
    side.sel = uuids;
    this.#renderEdited();
  }

  static async #onPin(event, target) {
    const { uuid } = target.closest('[data-uuid]').dataset;
    const pins = this.#pins;
    await game.user.setFlag(MODULE_ID, PINS_FLAG, pins.includes(uuid) ? pins.filter(u => u !== uuid) : [...pins, uuid]);
    this.render();
  }

  static #onSelectMembers(event, target) {
    const holder = fromUuidSync(target.closest('[data-uuid]').dataset.uuid);
    if (!holder) return;
    const { part } = target.dataset;
    this.#swapHolder(currentSide(this.#draft), holder, part ? [part] : HOLDERS[holder.type].parts.map(p => p.part));
    this.render();
  }

  static #onSwapHolders(event, target) {
    const side = this.#draft.sides[target.dataset.side];
    for (const holder of stuckHolders(side)) this.#swapHolder(side, holder, [target.dataset.part]);
    this.render();
  }

  #swapHolder(side, holder, parts) {
    const everyone = parts.flatMap(part => membersIn(holder, part)).map(actor => actor.uuid);
    const opposing = opposingActors(this.#draft, side);
    const members = everyone.filter(uuid => !opposing.has(uuid));
    if (!members.length) {
      const reason = everyone.length ? 'DMMGR.ACTORS.Warning.AllOpposing' : 'DMMGR.ACTORS.Warning.NoMembers';
      ui.notifications.info(t(reason, { name: holder.name }));
      return;
    }
    this.#addToList(members);
    side.sel = swapForMembers(side.sel, holder.uuid, members);
    this.dmmRolls.appliedPreset = null;
  }

  #addToList(uuids) {
    for (const uuid of uuids) this.dmmRolls.extra.add(uuid);
  }

  /* -------------------------------------------- */
  /*  Presets                                     */
  /* -------------------------------------------- */

  #setNaming(naming) {
    this.dmmRolls.naming = naming;
    this.render();
  }

  #confirmDelete(id) {
    this.dmmRolls.confirm = id;
    this.render();
  }

  static #onStartPreset() { this.#setNaming(true); }
  static #onCancelPreset() { this.#setNaming(false); }
  static #onSavePreset() { this.#savePreset(this.element.querySelector('[name="presetName"]')?.value); }

  async #savePreset(name) {
    const { seeded, ...snapshot } = foundry.utils.deepClone(this.#draft);
    const id = foundry.utils.randomID();
    const label = String(name ?? '').trim() || draftName(this.#draft);
    await game.user.setFlag(MODULE_ID, PRESETS_FLAG, [...this.#presets, { id, label, snapshot }]);
    this.dmmRolls.appliedPreset = id;
    this.#setNaming(false);
  }

  static #onApplyPreset(event, target) {
    const preset = this.#presets.find(p => p.id === target.dataset.preset);
    if (!preset) return;
    this.dmmRolls.draft = draftFromPreset(preset.snapshot);
    for (const side of this.#draft.sides) this.#addToList(side.sel);
    this.dmmRolls.appliedPreset = preset.id;
    this.dmmRolls.confirm = null;
    this.render();
  }

  static #onAskDeletePreset(event, target) { this.#confirmDelete(target.dataset.preset); }
  static #onCancelDeletePreset() { this.#confirmDelete(null); }

  static async #onDeletePreset(event, target) {
    await game.user.setFlag(MODULE_ID, PRESETS_FLAG, this.#presets.filter(p => p.id !== target.dataset.preset));
    this.#confirmDelete(null);
  }

  /* -------------------------------------------- */
  /*  Sending                                     */
  /* -------------------------------------------- */

  static async #onRequest() {
    if (this.dmmRolls.sending) return;
    this.#dropDeletedActors();
    const draft = this.#draft;
    const sides = activeSides(draft);
    if (sides.some(side => !side.sel.length)) {
      ui.notifications.warn(t('DMMGR.REQUEST.Warning.NoActors'));
      return;
    }
    const blocked = whyBlocked(draft);
    if (blocked) {
      ui.notifications.warn(blocked);
      return;
    }

    const [{ picks: [pick], sel }] = sides;
    if (isRestPick(pick)) await this.#requestRest(parsePick(pick).key, findActors(sel));
    else await this.#requestRolls();
  }

  async #requestRolls() {
    const { resolve } = this.#draft;
    const message = await this.#post(() => ChatMessage.implementation.create({
      type: CARD_TYPE,
      speaker: { alias: t('EDITOR.DND5E.Inline.RollRequest') },
      system: cardDataFrom(this.#draft),
    }));
    if (message && resolve !== 'chat') await message.system.dmmRollUnowned({ all: resolve === 'all' });
  }

  async #requestRest(type, actors) {
    const { resolve, note } = this.#draft;
    const message = await this.#post(() => postRestRequest(actors, type, note.trim()));
    if (message && resolve !== 'chat') await restNow(message, actors.filter(actor => resolve === 'all' || !actor.hasPlayerOwner));
  }

  /** Closes before any rolling, since dice take a while and it's easy to send a second card. */
  async #post(createMessage) {
    this.dmmRolls.sending = true;
    let message;
    try { message = await createMessage(); } finally { this.dmmRolls.sending = false; }
    // Another module can block the message, so stay open if it did.
    if (message) this.close();
    return message;
  }
}
