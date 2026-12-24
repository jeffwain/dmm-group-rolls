/** The right-click menu for a row on the card, including Edit Result. */
import { t } from '../i18n.js';
import { removeRow } from '../socket.js';

const GROUP = 'dmm-roll-card-row';

/** Foundry's menu only knows which message was clicked, so keep track of the row ourselves. */
let clickedRow = null;

export function trackClickedRow(element) {
  element.addEventListener('contextmenu', event => { clickedRow = event.target.closest('.dmm-roll-card-row'); });
  // The menu can also open from the message's own button, which isn't on a row.
  element.addEventListener('pointerdown', event => { if (event.button !== 2) clickedRow = null; });
}

const rowIn = messageEl => (messageEl.contains(clickedRow) ? clickedRow : null);

const messageFrom = messageEl => game.messages.get(messageEl.closest('[data-message-id]')?.dataset.messageId);

/** These click the row's own buttons, so they only show up when the button does. */
const BUTTON_OPTIONS = [
  { label: 'DMMGR.CARD.Action.Reroll', icon: 'fa-dice-d20', button: '[data-mode="reroll"]' },
  { label: 'DMMGR.CARD.Action.AddAdvantage', icon: 'fa-angles-up', button: '[data-mode="adv"]:not(.is-active)' },
  { label: 'DMMGR.CARD.Action.RemoveAdvantage', icon: 'fa-angles-up', button: '[data-mode="adv"].is-active' },
  { label: 'DMMGR.CARD.Action.AddDisadvantage', icon: 'fa-angles-down', button: '[data-mode="dis"]:not(.is-active)' },
  { label: 'DMMGR.CARD.Action.RemoveDisadvantage', icon: 'fa-angles-down', button: '[data-mode="dis"].is-active' },
  { label: 'DMMGR.CARD.Action.ClearRoll', icon: 'fa-eraser', button: '[data-action="dmmClear"]' },
];

export function addRowMenuOptions(app, options) {
  const findButton = (messageEl, button) => rowIn(messageEl)?.querySelector(`.dmm-roll-card-retro ${button}`);

  options.push({
    label: t('DMMGR.CARD.Action.EditResult'),
    icon: 'fa-solid fa-pen',
    group: GROUP,
    visible: messageEl => game.user.isGM && rowIn(messageEl)?.dataset.editable != null,
    onClick: (event, messageEl) => openEdit(rowIn(messageEl), messageFrom(messageEl)),
  });

  for (const { label, icon, button } of BUTTON_OPTIONS) {
    options.push({
      label: t(label),
      icon: `fa-solid ${icon}`,
      group: GROUP,
      visible: messageEl => !!findButton(messageEl, button),
      onClick: (event, messageEl) => findButton(messageEl, button)?.click(),
    });
  }

  // Works on unrolled rows too, so someone who's away doesn't hold up the result.
  options.push({
    label: t('DMMGR.CARD.Action.RemoveCharacter'),
    icon: 'fa-solid fa-user-xmark',
    group: GROUP,
    visible: messageEl => game.user.isGM && !!rowIn(messageEl),
    onClick: (event, messageEl) => removeClickedRow(rowIn(messageEl), messageFrom(messageEl)),
  });
}

const positionOf = rowEl => ({ side: Number(rowEl.dataset.side), row: Number(rowEl.dataset.row) });

function removeClickedRow(rowEl, message) {
  if (!rowEl || !message) return;
  const { side, row } = positionOf(rowEl);
  removeRow(message, { side, row, actor: message.system.sides[side]?.rows[row]?.actor });
}

/** Swaps the result for a number field. Enter saves, Escape or clicking away cancels. */
function openEdit(rowEl, message) {
  if (!rowEl || !message) return;
  const alreadyOpen = rowEl.querySelector('.dmm-roll-card-edit');
  if (alreadyOpen) {
    alreadyOpen.focus();
    return;
  }

  const { side, row } = positionOf(rowEl);
  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'numeric';
  input.className = 'dmm-roll-card-edit';
  input.setAttribute('aria-label', t('TABLE.Result'));
  input.value = message.system.sides[side]?.rows[row]?.roll?.total ?? '';

  const close = () => {
    input.remove();
    rowEl.classList.remove('is-editing');
  };

  const save = () => {
    // Allow the real minus sign too, since that's what modifiers show.
    const text = input.value.trim().replace('\u2212', '-');
    if (!/^-?\d+$/.test(text)) {
      ui.notifications.warn(t('DMMGR.CARD.Warning.WholeNumber'));
      return;
    }
    close();
    message.system.dmmSetTotal(side, row, Number(text));
  };

  input.addEventListener('blur', close);
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      save();
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  });

  rowEl.querySelector('.dmm-roll-card-actor')?.after(input);
  rowEl.classList.add('is-editing');
  // Wait for the menu to close or it takes focus right back.
  requestAnimationFrame(() => {
    input.focus();
    input.select();
  });
}
