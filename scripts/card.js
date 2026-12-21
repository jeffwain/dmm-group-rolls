/**
 * The roll request chat card: one row per actor in columns (portrait, name,
 * result, success, failure), so results compare at a glance. Results live on
 * the card. Hovering a result offers advantage, disadvantage and a reroll;
 * the GM can mark any row a success or failure by hand.
 */
import { MODULE_ID } from './constants.js';
import {
  article, canChangeRoll, canSeeResult, contestResult, effectiveDc, groupResult, isD20Pick, isJudged, isRestPick, marksFor, outcome,
  rowSuccesses, sideOptions, whoLabel,
} from './rules.js';
import { bestOptionFor, modifierLabel, optionLabel, optionsName, optionsTitle } from './catalog.js';
import { advantageOf, changeAdvantage, rollFor } from './rolling.js';
import { changeRow, removeRow } from './socket.js';

export const CARD_TYPE = `${MODULE_ID}.rollRequest`;

/** World setting: players may clear, reroll and change advantage on their own rows. */
export const REROLL_SETTING = 'allowPlayerReroll';
const allowReroll = () => game.settings.get(MODULE_ID, REROLL_SETTING);

const MARKS = {
  success: { kind: 'success', icon: 'fa-check', label: 'Mark success' },
  fail: { kind: 'fail', icon: 'fa-xmark', label: 'Mark failure' },
};

/** Built in init: dnd5e's base class exists by then. */
export function defineCardModel() {
  const { ArrayField, BooleanField, NumberField, ObjectField, SchemaField, StringField } = foundry.data.fields;
  const Base = dnd5e.dataModels.abstract.ChatMessageDataModel;

  class RollRequestData extends Base {
    static defineSchema() {
      return {
        mode: new StringField({ initial: 'roll' }),
        rollMode: new StringField({ initial: 'public' }),
        dc: new NumberField({ nullable: true, integer: true, initial: null }),
        showDc: new BooleanField({ initial: false }),
        note: new StringField({ initial: '' }),
        need: new NumberField({ integer: true, min: 0, initial: 3 }),
        score: new StringField({ initial: 'count' }),
        step: new NumberField({ integer: true, min: 1, initial: 5 }),
        compare: new StringField({ initial: 'total' }),
        sides: new ArrayField(new SchemaField({
          pick: new StringField({ required: true }),
          // Options each actor chooses between; empty on a single-roll card.
          picks: new ArrayField(new StringField()),
          ability: new StringField({ nullable: true, initial: null }),
          rows: new ArrayField(new SchemaField({
            actor: new StringField({ required: true }),
            // The option this row rolled, when there are several.
            pick: new StringField({ initial: '' }),
            roll: new ObjectField({ nullable: true, initial: null }),
            done: new BooleanField({ initial: false }),
            override: new StringField({ initial: '' }),
          })),
        })),
      };
    }

    static metadata = Object.freeze(foundry.utils.mergeObject(super.metadata, {
      actions: {
        dmmRollRow: RollRequestData.#onRollRow,
        dmmRetro: RollRequestData.#onRetro,
        dmmRetroOpen: RollRequestData.#onRetroOpen,
        dmmRetroClose: RollRequestData.#onRetroClose,
        dmmRemoveRow: RollRequestData.#onRemoveRow,
        dmmClear: RollRequestData.#onClear,
        dmmMark: RollRequestData.#onMark,
        dmmRollRemaining: RollRequestData.#onRollRemaining,
      },
      template: `modules/${MODULE_ID}/templates/roll-request-card.hbs`,
    }, { inplace: false }));

    /* ── Rendering ─────────────────────────────────────────────────────── */

    async _prepareContext() {
      const isGM = game.user.isGM;
      const showDc = isGM || this.showDc;
      const allRolled = this.sides.every(side => side.rows.every(row => row.roll || row.done));
      const sides = this.sides.map((side, s) => this.#sideContext(side, s, { isGM, showDc, allRolled }));
      const plain = this.sides.map(side => side.rows.map(row => this.#plainRow(side, row)));
      let summary = null;
      if (this.mode === 'group' && sides[0]) {
        const r = groupResult(plain[0], { need: this.need, score: this.score, step: this.step });
        const unit = `success${r.need === 1 ? '' : 'es'}`;
        summary = { text: `${r.value} of ${r.need} ${unit}`, state: r.passed === true ? 'success' : (r.passed === false ? 'fail' : 'pending'),
          label: r.passed === true ? 'The group succeeds' : (r.passed === false ? 'The group fails' : 'Waiting on rolls') };
        if (!isGM && !this.showDc) summary = null;
      }
      if (this.mode === 'contest' && sides.length === 2) {
        const r = contestResult(plain, this.compare);
        const names = sides.map(s => s.who);
        summary = { text: `${r.values[0]} vs ${r.values[1]}`,
          state: r.pending ? 'pending' : 'success',
          label: r.pending ? 'Waiting on rolls' : (r.winner === 'tie' ? 'Tie' : r.winner === 'none' ? 'Nobody wins' : `${names[r.winner]} win${sides[r.winner].rows.length > 1 ? '' : 's'}`) };
        if (!isGM && this.rollMode !== 'public') summary = null;
      }
      const remaining = isGM && this.sides.some(side => side.rows.some(row => !row.roll && !row.done));
      return { sides, summary, note: this.note, isGM, remaining, contest: this.mode === 'contest' };
    }

    #plainRow(side, row) {
      const dc = effectiveDc(side.pick, this.dc);
      return { total: row.roll ? row.roll.total : null, dc, override: row.override };
    }

    #sideContext(side, s, { isGM, showDc, allRolled }) {
      const dc = effectiveDc(side.pick, this.dc);
      const options = sideOptions(side);
      const multi = options.length > 1;
      const title = optionsTitle(options, side.ability);
      const dcText = dc != null && showDc && effectiveDc(side.pick, null) == null ? `DC ${dc}` : '';
      const lead = this.mode === 'contest' ? (s === 0 ? 'Roll off' : 'vs') : `Roll ${dcText ? 'a' : article(optionsName(options).name)}`;
      const d20 = isD20Pick(side.pick);
      const rows = side.rows.map((row, r) => {
        const actor = fromUuidSync(row.actor);
        const isOwner = !!actor?.isOwner;
        const visible = canSeeResult(this.rollMode, { isGM, isOwner });
        const rolled = !!row.roll || row.done;
        const ok = outcome({ total: row.roll?.total ?? null, dc, override: row.override });
        const rest = isRestPick(side.pick);
        const judged = isJudged({ isGM, visible, rolled, rest, showDc: this.showDc, override: row.override, dc, allRolled });
        const adv = row.roll && d20 ? advantageOf(row.roll) : 'normal';
        const worth = this.mode === 'group' ? rowSuccesses({ total: row.roll?.total ?? null, dc, override: row.override }, this) : 1;
        const canRoll = !rolled && isOwner;
        // Each option with this actor's modifier, the best one chosen to start.
        const best = multi && canRoll ? bestOptionFor(actor, options) : null;
        const choices = best ? options.map(pick => ({
          pick, selected: pick === best, label: `${optionLabel(pick, options)} ${modifierLabel(actor, pick, null)}`.trim(),
        })) : [];
        return {
          side: s, index: r,
          name: actor?.name ?? 'Unknown', img: actor?.img ?? 'icons/svg/mystery-man.svg',
          pending: !rolled, canRoll, choices,
          // The GM can type in a result, rolled or not; a rest has none.
          canEdit: isGM && !rest,
          used: multi && row.pick ? optionLabel(row.pick, options) : '',
          rested: row.done && !row.roll,
          visible, total: row.roll?.total,
          advLabel: adv === 'adv' ? 'ADV' : (adv === 'dis' ? 'DIS' : ''),
          canRetro: canChangeRoll({ isGM, isOwner, rolled: !!row.roll, rest, allowReroll: allowReroll() }),
          d20, advOn: adv === 'adv', disOn: adv === 'dis',
          canMark: isGM,
          marks: marksFor({ isGM, judged, ok }).map(kind => ({
            ...MARKS[kind], on: kind === 'success' ? ok === true : ok === false,
            // A pass worth more than one success shows the count in place of the tick.
            count: kind === 'success' && worth > 1 ? `${worth}×` : '',
          })),
        };
      });
      const names = side.rows.map(row => fromUuidSync(row.actor)?.name).filter(Boolean);
      // Only the GM sees a hidden DC, greyed out so it's clear players don't.
      const dcHidden = !!dcText && !this.showDc;
      return { index: s, lead, dcText, dcHidden, title, rows, who: whoLabel(names) };
    }

    _onRender(element, options) {
      super._onRender(element, options);
      element.classList.add('dmm-group-rolls', 'dmm-roll-card-message');
      // Note the row under a right-click (or none) for the chat menu's row actions.
      // Any other press clears it, so a menu opened another way shows no row actions.
      element.addEventListener('contextmenu', event => { menuRow = event.target.closest('.dmm-roll-card-row'); });
      element.addEventListener('pointerdown', event => { if (event.button !== 2) menuRow = null; });
      // Close a row's controls when focus leaves them or on Escape.
      element.addEventListener('focusout', event => {
        const controls = event.target.closest('.dmm-roll-card-retro');
        if (controls && !controls.contains(event.relatedTarget)) closeRetro(controls);
      });
      element.addEventListener('keydown', event => {
        const controls = event.target.closest('.dmm-roll-card-retro');
        if (event.key !== 'Escape' || !controls) return;
        closeRetro(controls);
        controls.closest('.dmm-roll-card-row')?.querySelector('.dmm-roll-card-retro-open')?.focus();
      });
    }

    /* ── Actions ───────────────────────────────────────────────────────── */

    #rowOf(target) {
      const el = target.closest('[data-side][data-row]');
      const side = Number(el.dataset.side);
      const row = Number(el.dataset.row);
      return { side, row, data: this.sides[side]?.rows[row], request: this.sides[side] };
    }

    static async #onRollRow(event, target) {
      const { side, row, data } = this.#rowOf(target);
      const actor = fromUuidSync(data?.actor);
      if (!actor?.isOwner || data.roll || data.done) return;
      const pick = target.closest('.dmm-roll-card-row')?.querySelector('[name="option"]')?.value;
      target.disabled = true;
      await this.dmmRollRow(side, row, { event, pick });
    }

    /**
     * What a row rolls: its pick and ability. With several options, the one
     * given (the row's chooser), else the one it rolled before, else the
     * actor's best; each rolled with the actor's own ability.
     */
    #requestFor(side, actor, { pick, data } = {}) {
      const options = sideOptions(side);
      if (options.length === 1) return { pick: side.pick, ability: side.ability, multi: false };
      const chosen = [pick, data?.pick].find(p => p && options.includes(p)) ?? bestOptionFor(actor, options);
      return { pick: chosen, ability: null, multi: true };
    }

    /**
     * GM: set a row's result by hand. A rolled row keeps its dice and takes
     * the new total; an unrolled one gets a plain number, as for dice rolled
     * at the table.
     */
    async dmmSetTotal(side, row, total) {
      const data = this.sides[side]?.rows[row];
      if (!game.user.isGM || !data) return;
      const roll = data.roll ? { ...foundry.utils.deepClone(data.roll), total } : (await new Roll(String(total)).evaluate()).toJSON();
      return changeRow(this.parent, { side, row, patch: { roll, done: true } });
    }

    /** Roll one row for its actor and record it. */
    async dmmRollRow(side, row, { event, pick } = {}) {
      const data = this.sides[side].rows[row];
      const actor = fromUuidSync(data.actor);
      const request = this.#requestFor(this.sides[side], actor, { pick });
      const dc = effectiveDc(request.pick, this.dc);
      const roll = await rollFor(actor, request, { dc, rollMode: this.rollMode, event });
      if (!roll) return;
      const patch = roll.rested ? { done: true } : { roll: roll.toJSON(), done: true };
      if (request.multi) patch.pick = request.pick;
      return changeRow(this.parent, { side, row, patch });
    }

    static async #onRetro(event, target) {
      const { side, row, data, request } = this.#rowOf(target);
      const actor = fromUuidSync(data?.actor);
      if (!this.#mayChange(actor, data, request)) return;
      const mode = target.dataset.mode;
      if (mode === 'reroll') {
        const rerolled = this.#requestFor(request, actor, { data });
        const dc = effectiveDc(rerolled.pick, this.dc);
        const roll = await rollFor(actor, rerolled, { dc, rollMode: this.rollMode, event });
        if (!roll || roll.rested) return;
        let fresh = roll.toJSON();
        const keepMode = advantageOf(data.roll);
        if (keepMode !== 'normal' && isD20Pick(request.pick)) fresh = (await changeAdvantage(fresh, keepMode, this.rollMode)).toJSON();
        return changeRow(this.parent, { side, row, patch: { roll: fresh } });
      }
      const current = advantageOf(data.roll);
      const next = mode === current ? 'normal' : mode;
      const roll = await changeAdvantage(data.roll, next, this.rollMode);
      return changeRow(this.parent, { side, row, patch: { roll: roll.toJSON() } });
    }

    /** Show the row's controls over it; only on this client, a re-render closes them. */
    /** The same check the template uses, so a stale card can't be used to get round the setting. */
    #mayChange(actor, data, request) {
      return canChangeRoll({
        isGM: game.user.isGM, isOwner: !!actor?.isOwner, rolled: !!data?.roll,
        rest: isRestPick(request.pick), allowReroll: allowReroll(),
      });
    }

    static #onRetroOpen(event, target) {
      const row = target.closest('.dmm-roll-card-row');
      row.classList.add('is-retro-open');
      // Cancel, so a stray Enter changes nothing.
      row.querySelector('.dmm-roll-card-retro [data-action="dmmRetroClose"]')?.focus();
    }

    /** Close the row's controls without changing anything, and hand focus back to its total. */
    static #onRetroClose(event, target) {
      const controls = target.closest('.dmm-roll-card-retro');
      closeRetro(controls);
      controls.closest('.dmm-roll-card-row')?.querySelector('.dmm-roll-card-retro-open')?.focus();
    }

    /** GM: take this actor off the card. */
    static async #onRemoveRow(event, target) {
      if (!game.user.isGM) return;
      const { side, row } = this.#rowOf(target);
      return removeRow(this.parent, { side, row });
    }

    /** Take the row back to not rolled. The GM's clear also drops a hand-set mark. */
    static async #onClear(event, target) {
      const { side, row, data, request } = this.#rowOf(target);
      const actor = fromUuidSync(data?.actor);
      if (!this.#mayChange(actor, data, request)) return;
      // Clear the option too, so the next roll can choose again.
      const patch = { roll: null, done: false, pick: '' };
      if (game.user.isGM) patch.override = '';
      return changeRow(this.parent, { side, row, patch });
    }

    /** GM: click ✓ or ✗. Clicking the mark that already shows clears the override. */
    static async #onMark(event, target) {
      if (!game.user.isGM) return;
      const { side, row, data } = this.#rowOf(target);
      const want = target.dataset.mark;
      const override = data.override === want ? '' : want;
      return changeRow(this.parent, { side, row, patch: { override } });
    }

    /** GM: roll every row nobody has rolled yet that no player owns. */
    static async #onRollRemaining() {
      if (!game.user.isGM) return;
      await this.dmmRollUnowned();
    }

    async dmmRollUnowned({ all = false } = {}) {
      for (const [s, side] of this.sides.entries()) {
        for (const [r, row] of side.rows.entries()) {
          if (row.roll || row.done) continue;
          const actor = fromUuidSync(row.actor);
          if (!actor || (!all && actor.hasPlayerOwner)) continue;
          await this.dmmRollRow(s, r);
        }
      }
    }
  }

  return RollRequestData;
}

function closeRetro(controls) {
  controls.closest('.dmm-roll-card-row')?.classList.remove('is-retro-open');
}

/* ── Chat Menu ───────────────────────────────────────────────────────────── */

/** The card row last right-clicked. */
let menuRow = null;

/** Each entry presses the row's own control, so it shows only where that control exists. */
const ROW_MENU = [
  { label: 'Reroll', icon: 'fa-dice-d20', control: '[data-mode="reroll"]' },
  { label: 'Roll with Advantage', icon: 'fa-angles-up', control: '[data-mode="adv"]:not(.is-active)' },
  { label: 'Remove Advantage', icon: 'fa-angles-up', control: '[data-mode="adv"].is-active' },
  { label: 'Roll with Disadvantage', icon: 'fa-angles-down', control: '[data-mode="dis"]:not(.is-active)' },
  { label: 'Remove Disadvantage', icon: 'fa-angles-down', control: '[data-mode="dis"].is-active' },
  { label: 'Clear Roll', icon: 'fa-eraser', control: '[data-action="dmmClear"]' },
  { label: 'Remove Character', icon: 'fa-user-xmark', control: '[data-action="dmmRemoveRow"]' },
];

/** The right-clicked row, if it's in this message and the GM may type in its result. */
const editableRow = target => (menuRow && target.contains(menuRow) && menuRow.dataset.editable != null ? menuRow : null);

/**
 * Put a number field in place of the row's result. Enter applies it; Escape
 * or clicking away leaves the result as it was. A re-render also drops it.
 */
function openEdit(rowEl, message) {
  const existing = rowEl.querySelector('.dmm-roll-card-edit');
  if (existing) return existing.focus();
  const side = Number(rowEl.dataset.side);
  const row = Number(rowEl.dataset.row);
  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'numeric';
  input.className = 'dmm-roll-card-edit';
  input.setAttribute('aria-label', 'Result');
  input.value = message.system.sides[side]?.rows[row]?.roll?.total ?? '';
  const close = () => { input.remove(); rowEl.classList.remove('is-editing'); };
  input.addEventListener('blur', close);
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (event.key !== 'Enter') return;
    event.preventDefault();
    // Accept the true minus sign the card shows as well as a hyphen.
    const text = input.value.trim().replace('\u2212', '-');
    if (!/^-?\d+$/.test(text)) return ui.notifications.warn('Enter a whole number.');
    close();
    message.system.dmmSetTotal(side, row, Number(text));
  });
  rowEl.querySelector('.dmm-roll-card-actor')?.after(input);
  rowEl.classList.add('is-editing');
  // After the menu has closed, so its click doesn't take focus straight back.
  requestAnimationFrame(() => { input.focus(); input.select(); });
}

/** getChatMessageContextOptions: the right-clicked row's actions, in their own group below Delete. */
export function addRowMenuOptions(app, options) {
  options.push({
    label: 'Edit Result', icon: 'fa-solid fa-pen', group: 'dmm-roll-card-row',
    visible: target => game.user.isGM && !!editableRow(target),
    onClick: (event, target) => {
      const message = game.messages.get(target.closest('[data-message-id]')?.dataset.messageId);
      const rowEl = editableRow(target);
      if (message && rowEl) openEdit(rowEl, message);
    },
  });
  // target is the message element; a row from another message doesn't count.
  const controlIn = (target, control) => (menuRow && target.contains(menuRow) ? menuRow.querySelector(`.dmm-roll-card-retro ${control}`) : null);
  for (const { label, icon, control } of ROW_MENU) {
    options.push({
      label, icon: `fa-solid ${icon}`, group: 'dmm-roll-card-row',
      visible: target => !!controlIn(target, control),
      onClick: (event, target) => controlIn(target, control)?.click(),
    });
  }
}
