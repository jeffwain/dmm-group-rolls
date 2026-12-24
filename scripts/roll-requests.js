import { defineCardModel } from './card/card.js';
import { addRowMenuOptions } from './card/row-menu.js';
import { defaultAbility } from './catalog.js';
import { CARD_TYPE, MODULE_ID, REROLL_SETTING } from './constants.js';
import { t } from './i18n.js';
import { placeLauncher } from './launcher.js';
import { requestToCard } from './rules/picks.js';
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
  Hooks.on('renderSceneControls', () => placeLauncher());
  Hooks.on('renderPlayers', () => placeLauncher());
  // dnd5e adds its bastion button back when these change, so get above it again.
  Hooks.on('updateSetting', setting => { if (setting.key?.startsWith('dnd5e.bastion')) setTimeout(placeLauncher, 0); });
  Hooks.on('preCreateChatMessage', replaceGroupRequest);
  Hooks.on('getChatMessageContextOptions', addRowMenuOptions);
}

/** Swaps a dnd5e group request for our card. Returning false stops dnd5e's. */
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
