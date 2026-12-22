/**
 * Roll requests: the GM's Request Roll dialog and the chat card it posts.
 */
import { MODULE_ID, REROLL_SETTING } from './constants.js';
import { addRowMenuOptions, CARD_TYPE, defineCardModel } from './card.js';
import { defaultAbility } from './catalog.js';
import { placeLauncher } from './launcher.js';
import { RollRequestApp } from './request-app.js';
import { requestToCard } from './rules.js';
import { registerSocket } from './socket.js';

const REPLACE_SETTING = 'replaceGroupRequests';

export function registerRollRequests() {
  Hooks.once('init', () => {
    CONFIG.ChatMessage.dataModels[CARD_TYPE] = defineCardModel();
    game.settings.register(MODULE_ID, REPLACE_SETTING, {
      name: 'Use the roll card for group requests',
      hint: "Group sheet skill checks, saving throws and Tidy's ability checks post this module's roll card instead of dnd5e's. Rests keep dnd5e's card.",
      scope: 'world',
      config: true,
      type: Boolean,
      default: true,
    });
    game.settings.register(MODULE_ID, REROLL_SETTING, {
      name: 'Allow players to reroll',
      hint: 'Players can clear, reroll and change advantage on roll card rows for actors they own. The GM always can.',
      scope: 'world',
      config: true,
      type: Boolean,
      default: false,
    });
  });
  Hooks.once('ready', () => {
    registerSocket();
    placeLauncher();
  });
  // dnd5e re-adds its bastion button when its settings change; stay above it.
  Hooks.on('renderSceneControls', () => placeLauncher());
  // Each players render rebuilds the list the button lives in.
  Hooks.on('renderPlayers', () => placeLauncher());
  Hooks.on('updateSetting', setting => { if (setting.key?.startsWith('dnd5e.bastion')) setTimeout(placeLauncher, 0); });
  Hooks.on('preCreateChatMessage', replaceGroupRequest);
  Hooks.on('getChatMessageContextOptions', addRowMenuOptions);
}

/**
 * Post this module's card in place of a dnd5e group request, and stop dnd5e's.
 * Runs only on the client creating the message.
 */
function replaceGroupRequest(message) {
  if (message.type !== 'request' || !game.settings.get(MODULE_ID, REPLACE_SETTING)) return;
  const system = requestToCard(message._source.system ?? {});
  if (!system) return;
  for (const side of system.sides) {
    if (side.pick.startsWith('skill:')) side.ability ??= defaultAbility(side.pick);
  }
  ChatMessage.implementation.create({ type: CARD_TYPE, speaker: { alias: 'Roll Request' }, system })
    .catch(err => console.error(`${MODULE_ID} | Couldn't post the roll card for a group request`, err));
  return false;
}

export const rollRequestApi = {
  open: () => RollRequestApp.open(),
  cardType: CARD_TYPE,
  moduleId: MODULE_ID,
};
