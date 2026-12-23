/**
 * The roll request chat card: one row per actor in columns (portrait, name,
 * result, success, failure), so results compare at a glance. Results live on
 * the card. Hovering a result offers advantage, disadvantage and a reroll;
 * the GM can mark any row a success or failure by hand.
 */
import { MODULE_ID, REROLL_SETTING } from './constants.js';
import {
  canChangeRoll, canSeeResult, contestResult, effectiveDc, groupResult, isD20Pick, isDeathPick, isFinalPick, isJudged, isRestPick,
  marksFor, outcome, parsePick, rowIndex, rowSuccesses, showContestScores, sideOptions,
} from './rules.js';
import { bestOptionFor, cardHeading, contestLead, modifierLabel, optionLabel, whoLabel } from './catalog.js';
import { plural, t } from './i18n.js';
import { advantageOf, changeAdvantage, rollFor, setInitiative } from './rolling.js';
import { canRecord, changeRow, removeRow } from './socket.js';

export const CARD_TYPE = `${MODULE_ID}.rollRequest`;

const allowReroll = () => game.settings.get(MODULE_ID, REROLL_SETTING);

const MARKS = {
  success: { kind: 'success', icon: 'fa-check', label: 'DMMGR.CARD.Action.MarkSuccess' },
  fail: { kind: 'fail', icon: 'fa-xmark', label: 'DMMGR.CARD.Action.MarkFailure' },
};

/** Rows this client is rolling now, so a second click or a re-rendered button can't roll one twice. */
const rolling = new Set();

/** Why a roll-off or group roll has no result yet. */
const pendingLabel = (allRolled, isGM) => {
  if (!allRolled) return t('DMMGR.CARD.Summary.WaitingForRolls');
  return t(isGM ? 'DMMGR.CARD.Summary.MarkRolls' : 'DMMGR.CARD.Summary.WaitingForGM');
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
        // Players see only "Roll a d20" (or "Roll 1d20 at DC 15"), not what the check is.
        hideType: new BooleanField({ initial: false }),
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
      const allRolled = this.sides.every(side => side.rows.every(row => row.roll || row.done));
      const sides = this.sides.map((side, s) => this.#sideContext(side, s, { isGM, allRolled }));
      const plain = this.sides.map(side => side.rows.map(row => this.#plainRow(side, row)));
      let summary = null;
      if (this.mode === 'group' && sides[0]) {
        const r = groupResult(plain[0], { need: this.need, score: this.score, step: this.step });
        summary = { text: plural('DMMGR.CARD.Summary.Successes', r.need, { value: r.value }), state: r.passed === true ? 'success' : (r.passed === false ? 'fail' : 'pending'),
          label: r.passed === true ? t('DMMGR.CARD.Summary.GroupSucceeds') : (r.passed === false ? t('DMMGR.CARD.Summary.GroupFails') : pendingLabel(allRolled, isGM)) };
        if (!isGM && (!this.showDc || this.rollMode !== 'public')) summary = null;
      }
      if (this.mode === 'contest' && sides.length === 2) {
        const r = contestResult(plain, this.compare);
        const names = sides.map(s => s.who);
        const hiddenDc = !this.showDc && plain.some(rows => rows.some(row => row.dc != null));
        const scores = showContestScores({ isGM, hiddenDc, compare: this.compare, pending: r.pending });
        summary = { text: scores ? t('DMMGR.ROLL.Versus', { first: r.values[0], second: r.values[1] }) : '',
          state: r.pending ? 'pending' : 'success',
          label: r.pending ? pendingLabel(allRolled, isGM) : (r.winner === 'tie' ? t('DMMGR.CARD.Summary.Tie') : r.winner === 'none' ? t('DMMGR.CARD.Summary.NobodyWins')
            : plural('DMMGR.CARD.Summary.Wins', sides[r.winner].rows.length, { names: names[r.winner] })) };
        if (!isGM && this.rollMode !== 'public') summary = null;
      }
      const remaining = isGM && this.sides.some(side => side.rows.some(row => !row.roll && !row.done));
      return { sides, summary, note: this.note, isGM, remaining, contest: this.mode === 'contest' };
    }

    #plainRow(side, row) {
      const dc = effectiveDc(side.pick, this.dc);
      return { total: row.roll ? row.roll.total : null, dc, override: row.override };
    }

    #sideContext(side, s, { isGM, allRolled }) {
      const dc = effectiveDc(side.pick, this.dc);
      const options = sideOptions(side);
      const multi = options.length > 1;
      const heading = cardHeading({
        picks: options, ability: side.ability, dc: this.dc, showDc: this.showDc, hideType: this.hideType, isGM,
        lead: this.mode === 'contest' ? contestLead(s) : null,
      });
      const d20 = isD20Pick(side.pick);
      const rows = side.rows.map((row, r) => {
        const actor = fromUuidSync(row.actor);
        const isOwner = !!actor?.isOwner;
        const visible = canSeeResult(this.rollMode, { isGM, isOwner });
        const rolled = !!row.roll || row.done;
        const ok = outcome({ total: row.roll?.total ?? null, dc, override: row.override });
        const rest = isRestPick(side.pick);
        const final = isFinalPick(side.pick);
        // With the roll type hidden, an instant mark would say it's a death save.
        const knownDc = isDeathPick(side.pick) && !this.hideType;
        const judged = isJudged({ isGM, visible, rolled, rest, showDc: this.showDc, override: row.override, knownDc, allRolled });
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
          name: actor?.name ?? t('COMMON.Unknown'), img: actor?.img ?? 'icons/svg/mystery-man.svg',
          pending: !rolled, canRoll, choices,
          // The GM can type in a result, rolled or not.
          canEdit: isGM && !final,
          used: multi && row.pick ? optionLabel(row.pick, options) : '',
          rested: row.done && !row.roll,
          visible, total: row.roll?.total,
          advLabel: adv === 'adv' ? t('DMMGR.CARD.Advantage.Abbreviation') : (adv === 'dis' ? t('DMMGR.CARD.Disadvantage.Abbreviation') : ''),
          canRetro: canChangeRoll({ isGM, isOwner, rolled: !!row.roll, final, allowReroll: allowReroll() }),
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
      return { index: s, heading, rows, who: whoLabel(names) };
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
      let recorded = false;
      try { recorded = await this.dmmRollRow(side, row, { event, pick }); }
      // Cancelled, refused or failed: nothing re-renders the card, so give the button back.
      finally { if (!recorded) target.disabled = false; }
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
      if (!game.user.isGM || !data || isFinalPick(this.sides[side].pick)) return;
      const roll = data.roll ? { ...foundry.utils.deepClone(data.roll), total } : (await new Roll(String(total)).evaluate()).toJSON();
      await this.#syncInitiative(side, fromUuidSync(data.actor), total);
      return changeRow(this.parent, { side, row, actor: data.actor, patch: { roll, done: true } });
    }

    /** Keep the combat tracker on the card's initiative; null when it's cleared. */
    async #syncInitiative(side, actor, total) {
      const { kind, key } = parsePick(this.sides[side].pick);
      if (actor && kind === 'other' && key === 'init') await setInitiative(actor, total);
    }

    /** Roll one row for its actor and record it. Resolves to whether there was a result to record. */
    async dmmRollRow(side, row, { event, pick } = {}) {
      const data = this.sides[side].rows[row];
      const id = `${this.parent.id}.${side}.${data.actor}`;
      if (rolling.has(id) || !canRecord()) return false;
      rolling.add(id);
      try {
        const actor = fromUuidSync(data.actor);
        const request = this.#requestFor(this.sides[side], actor, { pick });
        const dc = effectiveDc(request.pick, this.dc);
        const roll = await rollFor(actor, request, { dc, rollMode: this.rollMode, event });
        if (!roll) return false;
        if (!roll.rested) await this.#syncInitiative(side, actor, roll.total);
        const patch = roll.rested ? { done: true } : { roll: roll.toJSON(), done: true };
        if (request.multi) patch.pick = request.pick;
        await changeRow(this.parent, { side, row, actor: data.actor, first: true, patch });
        return true;
      } finally { rolling.delete(id); }
    }

    static async #onRetro(event, target) {
      const { side, row, data, request } = this.#rowOf(target);
      const actor = fromUuidSync(data?.actor);
      if (!this.#mayChange(actor, data, request) || !canRecord()) return;
      const mode = target.dataset.mode;
      const record = async roll => {
        await this.#syncInitiative(side, actor, roll.total);
        return changeRow(this.parent, { side, row, actor: data.actor, patch: { roll: roll.toJSON() } });
      };
      if (mode === 'reroll') {
        const rerolled = this.#requestFor(request, actor, { data });
        const dc = effectiveDc(rerolled.pick, this.dc);
        const roll = await rollFor(actor, rerolled, { dc, rollMode: this.rollMode, event });
        if (!roll) return;
        const keepMode = advantageOf(data.roll);
        const keep = keepMode !== 'normal' && isD20Pick(request.pick);
        return record(keep ? await changeAdvantage(roll.toJSON(), keepMode, this.rollMode) : roll);
      }
      const current = advantageOf(data.roll);
      const next = mode === current ? 'normal' : mode;
      return record(await changeAdvantage(data.roll, next, this.rollMode));
    }

    /** The same check the template uses, so a stale card can't be used to get round the setting. */
    #mayChange(actor, data, request) {
      return canChangeRoll({
        isGM: game.user.isGM, isOwner: !!actor?.isOwner, rolled: !!data?.roll,
        final: isFinalPick(request.pick), allowReroll: allowReroll(),
      });
    }

    /** Show the row's controls over it; only on this client, a re-render closes them. */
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
      const { side, row, data } = this.#rowOf(target);
      return removeRow(this.parent, { side, row, actor: data?.actor });
    }

    /** Take the row back to not rolled. The GM's clear also drops a hand-set mark. */
    static async #onClear(event, target) {
      const { side, row, data, request } = this.#rowOf(target);
      const actor = fromUuidSync(data?.actor);
      if (!this.#mayChange(actor, data, request) || !canRecord()) return;
      await this.#syncInitiative(side, actor, null);
      // Clear the option too, so the next roll can choose again.
      const patch = { roll: null, done: false, pick: '' };
      if (game.user.isGM) patch.override = '';
      return changeRow(this.parent, { side, row, actor: data.actor, patch });
    }

    /** GM: click ✓ or ✗. Clicking the mark that already shows clears the override. */
    static async #onMark(event, target) {
      if (!game.user.isGM) return;
      const { side, row, data } = this.#rowOf(target);
      const want = target.dataset.mark;
      const override = data.override === want ? '' : want;
      return changeRow(this.parent, { side, row, actor: data.actor, patch: { override } });
    }

    /** GM: roll every row nobody has rolled yet that no player owns. */
    static async #onRollRemaining() {
      if (!game.user.isGM) return;
      await this.dmmRollUnowned();
    }

    async dmmRollUnowned({ all = false } = {}) {
      const waiting = this.sides.flatMap((side, s) => side.rows.map(row => ({ s, uuid: row.actor })));
      for (const { s, uuid } of waiting) {
        // Each roll takes a while, so look at the card as it is now: rows may have been rolled or removed.
        const card = this.parent.system;
        const r = rowIndex(card.sides[s].rows, -1, uuid);
        const row = card.sides[s].rows[r];
        if (!row || row.roll || row.done) continue;
        const actor = fromUuidSync(uuid);
        if (!actor || (!all && actor.hasPlayerOwner)) continue;
        await card.dmmRollRow(s, r);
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
  { label: 'DMMGR.CARD.Action.Reroll', icon: 'fa-dice-d20', control: '[data-mode="reroll"]' },
  { label: 'DMMGR.CARD.Action.AddAdvantage', icon: 'fa-angles-up', control: '[data-mode="adv"]:not(.is-active)' },
  { label: 'DMMGR.CARD.Action.RemoveAdvantage', icon: 'fa-angles-up', control: '[data-mode="adv"].is-active' },
  { label: 'DMMGR.CARD.Action.AddDisadvantage', icon: 'fa-angles-down', control: '[data-mode="dis"]:not(.is-active)' },
  { label: 'DMMGR.CARD.Action.RemoveDisadvantage', icon: 'fa-angles-down', control: '[data-mode="dis"].is-active' },
  { label: 'DMMGR.CARD.Action.ClearRoll', icon: 'fa-eraser', control: '[data-action="dmmClear"]' },
];

/** The right-clicked row, if it's in this message. target is the message element. */
const rowIn = target => (menuRow && target.contains(menuRow) ? menuRow : null);

/** The same, if the GM may type in its result. */
const editableRow = target => (rowIn(target)?.dataset.editable != null ? menuRow : null);

const messageOf = target => game.messages.get(target.closest('[data-message-id]')?.dataset.messageId);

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
  input.setAttribute('aria-label', t('TABLE.Result'));
  input.value = message.system.sides[side]?.rows[row]?.roll?.total ?? '';
  const close = () => { input.remove(); rowEl.classList.remove('is-editing'); };
  input.addEventListener('blur', close);
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (event.key !== 'Enter') return;
    event.preventDefault();
    // Accept the true minus sign the card shows as well as a hyphen.
    const text = input.value.trim().replace('\u2212', '-');
    if (!/^-?\d+$/.test(text)) return ui.notifications.warn(t('DMMGR.CARD.Warning.WholeNumber'));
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
    label: t('DMMGR.CARD.Action.EditResult'), icon: 'fa-solid fa-pen', group: 'dmm-roll-card-row',
    visible: target => game.user.isGM && !!editableRow(target),
    onClick: (event, target) => {
      const message = messageOf(target);
      const rowEl = editableRow(target);
      if (message && rowEl) openEdit(rowEl, message);
    },
  });
  const controlIn = (target, control) => rowIn(target)?.querySelector(`.dmm-roll-card-retro ${control}`) ?? null;
  for (const { label, icon, control } of ROW_MENU) {
    options.push({
      label: t(label), icon: `fa-solid ${icon}`, group: 'dmm-roll-card-row',
      visible: target => !!controlIn(target, control),
      onClick: (event, target) => controlIn(target, control)?.click(),
    });
  }
  // On any row, rolled or not, so an absent player can't hold up the result.
  options.push({
    label: t('DMMGR.CARD.Action.RemoveCharacter'), icon: 'fa-solid fa-user-xmark', group: 'dmm-roll-card-row',
    visible: target => game.user.isGM && !!rowIn(target),
    onClick: (event, target) => {
      const message = messageOf(target);
      const rowEl = rowIn(target);
      if (!message || !rowEl) return;
      const side = Number(rowEl.dataset.side);
      const row = Number(rowEl.dataset.row);
      removeRow(message, { side, row, actor: message.system.sides[side]?.rows[row]?.actor });
    },
  });
}
