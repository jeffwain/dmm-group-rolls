/**
 * The Request Roll button. Goes in the players list above dnd5e's bastion button and
 * Item Piles' trade button, or under the scene controls if there's no players list.
 */
import { t } from './i18n.js';
import { RollRequestApp } from './dialog/request-app.js';

const BUTTON_ID = 'dmm-roll-request-button';

export function placeLauncher() {
  if (!game.user.isGM) return;
  let button = document.getElementById(BUTTON_ID);
  if (!button) {
    button = document.createElement('button');
    button.type = 'button';
    button.id = BUTTON_ID;
    button.className = 'dmm-roll-request-launcher faded-ui';
    button.innerHTML = '<i class="fa-solid fa-dice-d20" inert></i><span></span>';
    button.querySelector('span').textContent = t('EDITOR.DND5E.Inline.RequestRoll');
    button.addEventListener('click', () => RollRequestApp.open());
  }

  const list = document.querySelector('#players-active .players-list');
  if (list) {
    button.classList.add('is-in-players');
    button.classList.remove('faded-ui');
    const below = list.querySelector('#bastion-turn, .item-piles-player-list-trade-button');
    if (below) {
      if (button.nextElementSibling !== below) below.before(button);
    } else if (button.parentElement !== list || list.lastElementChild !== button) {
      list.append(button);
    }
    return;
  }

  button.classList.remove('is-in-players');
  button.classList.add('faded-ui');
  const bastion = document.getElementById('bastion-turn');
  if (bastion) {
    if (button.nextElementSibling !== bastion) bastion.before(button);
    return;
  }
  const controls = document.querySelector('#controls, #scene-controls');
  if (controls && controls.nextElementSibling !== button) controls.after(button);
}
