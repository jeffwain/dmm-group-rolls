/** The roll request card. Results are saved on the card itself instead of posting a message per roll. */
import { bestOptionFor } from '../catalog.js';
import { MODULE_ID } from '../constants.js';
import { advantageOf, changeAdvantage, rollFor, setInitiative } from '../rolling.js';
import { effectiveDc, isD20Pick, isFinalPick, sideOptions } from '../rules/picks.js';
import { canRecord, changeRow, removeRow, rowIndex } from '../socket.js';
import { trackClickedRow } from './row-menu.js';
import { canChangeRow, cardView, isRolled } from './view.js';

/** Rows we're rolling right now, so a double click doesn't roll twice. */
const rolling = new Set();

/** Has to wait for init, dnd5e's base class isn't there before that. */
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
        hideType: new BooleanField({ initial: false }),
        note: new StringField({ initial: '' }),
        need: new NumberField({ integer: true, min: 0, initial: 3 }),
        score: new StringField({ initial: 'count' }),
        step: new NumberField({ integer: true, min: 1, initial: 5 }),
        compare: new StringField({ initial: 'total' }),
        sides: new ArrayField(new SchemaField({
          pick: new StringField({ required: true }),
          /** Set when players choose between several rolls. */
          picks: new ArrayField(new StringField()),
          ability: new StringField({ nullable: true, initial: null }),
          rows: new ArrayField(new SchemaField({
            actor: new StringField({ required: true }),
            /** Which of the side's picks they went with. */
            pick: new StringField({ initial: '' }),
            roll: new ObjectField({ nullable: true, initial: null }),
            done: new BooleanField({ initial: false }),
            /** The GM's mark, 'success' or 'fail'. */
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

    async _prepareContext() {
      return cardView(this);
    }

    _onRender(element, options) {
      super._onRender(element, options);
      element.classList.add('dmm-group-rolls', 'dmm-roll-card-message');
      trackClickedRow(element);
      element.addEventListener('focusout', event => {
        const controls = event.target.closest('.dmm-roll-card-retro');
        if (controls && !controls.contains(event.relatedTarget)) closeControls(controls);
      });
      element.addEventListener('keydown', event => {
        const controls = event.target.closest('.dmm-roll-card-retro');
        if (controls && event.key === 'Escape') closeControls(controls, { refocus: true });
      });
    }

    /* -------------------------------------------- */
    /*  Rolling                                     */
    /* -------------------------------------------- */

    /** Resolves to whether there was a result to save. */
    async dmmRollRow(side, row, { event, pick } = {}) {
      const data = this.sides[side].rows[row];
      const id = `${this.parent.id}.${side}.${data.actor}`;
      if (rolling.has(id) || !canRecord()) return false;
      rolling.add(id);
      try {
        const actor = fromUuidSync(data.actor);
        const request = this.#requestFor(this.sides[side], actor, pick);
        const roll = await this.#roll(actor, request, event);
        if (!roll) return false;
        if (!roll.rested) await this.#syncInitiative(side, actor, roll.total);
        const patch = roll.rested ? { done: true } : { roll: roll.toJSON(), done: true };
        if (sideOptions(this.sides[side]).length > 1) patch.pick = request.pick;
        await changeRow(this.parent, { side, row, actor: data.actor, first: true, patch });
        return true;
      } finally { rolling.delete(id); }
    }

    async dmmRollUnowned({ all = false } = {}) {
      const waiting = this.sides.flatMap((side, s) => side.rows.map(row => ({ s, uuid: row.actor })));
      for (const { s, uuid } of waiting) {
        // Rolls take a while, so check the card again in case someone rolled or was removed.
        const card = this.parent.system;
        const { rows } = card.sides[s];
        const r = rowIndex(rows, -1, uuid);
        const actor = fromUuidSync(uuid);
        if (r < 0 || isRolled(rows[r]) || !actor) continue;
        if (!all && actor.hasPlayerOwner) continue;
        await card.dmmRollRow(s, r);
      }
    }

    /** Set a result by hand. Keeps the dice if there are any. */
    async dmmSetTotal(side, row, total) {
      const data = this.sides[side]?.rows[row];
      if (!game.user.isGM || !data || isFinalPick(this.sides[side].pick)) return;
      const roll = data.roll
        ? { ...foundry.utils.deepClone(data.roll), total }
        : (await new Roll(String(total)).evaluate()).toJSON();
      await this.#syncInitiative(side, fromUuidSync(data.actor), total);
      return changeRow(this.parent, { side, row, actor: data.actor, patch: { roll, done: true } });
    }

    /** With several options, use the one they picked or whichever they're best at. */
    #requestFor(side, actor, pick) {
      const options = sideOptions(side);
      if (options.length === 1) return { pick: side.pick, ability: side.ability };
      return { pick: options.includes(pick) ? pick : bestOptionFor(actor, options), ability: null };
    }

    #roll(actor, request, event) {
      return rollFor(actor, request, { dc: effectiveDc(request.pick, this.dc), rollMode: this.rollMode, event });
    }

    async #syncInitiative(side, actor, total) {
      if (actor && this.sides[side].pick === 'other:init') await setInitiative(actor, total);
    }

    /* -------------------------------------------- */
    /*  Actions                                     */
    /* -------------------------------------------- */

    #rowOf(target) {
      const el = target.closest('[data-side][data-row]');
      const side = Number(el.dataset.side);
      const row = Number(el.dataset.row);
      const data = this.sides[side]?.rows[row];
      return { side, row, data, request: this.sides[side], actor: fromUuidSync(data?.actor) };
    }

    static async #onRollRow(event, target) {
      const { side, row, data, actor } = this.#rowOf(target);
      if (!actor?.isOwner || isRolled(data)) return;
      const pick = target.closest('.dmm-roll-card-row')?.querySelector('[name="option"]')?.value;
      target.disabled = true;
      let recorded = false;
      try { recorded = await this.dmmRollRow(side, row, { event, pick }); }
      // Nothing re-renders if it was cancelled, so turn the button back on.
      finally { if (!recorded) target.disabled = false; }
    }

    static async #onRetro(event, target) {
      const { side, row, data, request, actor } = this.#rowOf(target);
      if (!canChangeRow(actor, data, request) || !canRecord()) return;
      const { mode } = target.dataset;
      const current = advantageOf(data.roll);

      let roll;
      if (mode === 'reroll') {
        roll = await this.#roll(actor, this.#requestFor(request, actor, data.pick), event);
        if (!roll) return;
        // Rerolls keep the advantage they had.
        if (current !== 'normal' && isD20Pick(request.pick)) roll = await changeAdvantage(roll.toJSON(), current, this.rollMode);
      } else {
        roll = await changeAdvantage(data.roll, mode === current ? 'normal' : mode, this.rollMode);
      }

      await this.#syncInitiative(side, actor, roll.total);
      return changeRow(this.parent, { side, row, actor: data.actor, patch: { roll: roll.toJSON() } });
    }

    static #onRetroOpen(event, target) {
      const row = target.closest('.dmm-roll-card-row');
      row.classList.add('is-retro-open');
      // Start on Cancel so that a stray Enter doesn't change the roll.
      row.querySelector('.dmm-roll-card-retro [data-action="dmmRetroClose"]')?.focus();
    }

    static #onRetroClose(event, target) {
      closeControls(target.closest('.dmm-roll-card-retro'), { refocus: true });
    }

    static async #onRemoveRow(event, target) {
      if (!game.user.isGM) return;
      const { side, row, data } = this.#rowOf(target);
      return removeRow(this.parent, { side, row, actor: data?.actor });
    }

    static async #onClear(event, target) {
      const { side, row, data, request, actor } = this.#rowOf(target);
      if (!canChangeRow(actor, data, request) || !canRecord()) return;
      await this.#syncInitiative(side, actor, null);
      const patch = { roll: null, done: false, pick: '' };
      if (game.user.isGM) patch.override = '';
      return changeRow(this.parent, { side, row, actor: data.actor, patch });
    }

    /** Clicking a mark that's already on turns it off. */
    static async #onMark(event, target) {
      if (!game.user.isGM) return;
      const { side, row, data } = this.#rowOf(target);
      const { mark } = target.dataset;
      const override = data.override === mark ? '' : mark;
      return changeRow(this.parent, { side, row, actor: data.actor, patch: { override } });
    }

    static async #onRollRemaining() {
      if (game.user.isGM) await this.dmmRollUnowned();
    }
  }

  return RollRequestData;
}

function closeControls(controls, { refocus = false } = {}) {
  const row = controls.closest('.dmm-roll-card-row');
  row?.classList.remove('is-retro-open');
  if (refocus) row?.querySelector('.dmm-roll-card-retro-open')?.focus();
}
