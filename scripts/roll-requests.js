/**
 * Roll requests: the GM's Request Roll dialog and the chat card it posts.
 */
import { MODULE_ID, REROLL_SETTING } from './constants.js';
import { addRowMenuOptions, CARD_TYPE, defineCardModel } from './card.js';
import { defaultAbility } from './catalog.js';
import { t } from './i18n.js';
import { placeLauncher } from './launcher.js';
import { RollRequestApp } from './request-app.js';
import { requestToCard } from './rules.js';
import { registerSocket } from './socket.js';

const REPLACE_SETTING = 'replaceGroupRequests';

export function registerRollRequests() {
  Hooks.once('init', () => {
    CONFIG.ChatMessage.dataModels[CARD_TYPE] = defineCardModel();
    game.settings.register(MODULE_ID, REPLACE_SETTING, {
      name: 'DMMGR.SETTINGS.ReplaceGroupRequests.name',
      hint: 'DMMGR.SETTINGS.ReplaceGroupRequests.hint',
      scope: 'world',
      config: true,
      type: Boolean,
      default: true,
    });
    game.settings.register(MODULE_ID, REROLL_SETTING, {
      name: 'DMMGR.SETTINGS.PlayerReroll.name',
      hint: 'DMMGR.SETTINGS.PlayerReroll.hint',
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
  ChatMessage.implementation.create({ type: CARD_TYPE, speaker: { alias: t('EDITOR.DND5E.Inline.RollRequest') }, system })
    .catch(err => console.error(`${MODULE_ID} | Couldn't post the roll card for a group request`, err));
  return false;
}

export const rollRequestApi = {
  open: () => RollRequestApp.open(),
  cardType: CARD_TYPE,
  moduleId: MODULE_ID,
};
