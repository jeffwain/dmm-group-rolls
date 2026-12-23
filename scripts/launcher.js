/**
 * A "Request Roll" button for the GM. It sits at the end of the active players
 * list, above dnd5e's bastion button and Item Piles' "Request Trade" when those
 * are there too. With no players list it falls back to its old spot above the
 * bastion button, under the scene controls.
 */
import { t } from './i18n.js';
import { RollRequestApp } from './request-app.js';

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
    // The players list isn't faded like the canvas-edge buttons are.
    button.classList.add('is-in-players');
    button.classList.remove('faded-ui');
    // Whichever of these is in the list goes below us; Item Piles appends its
    // trade button on each render, so it lands after us either way.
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
