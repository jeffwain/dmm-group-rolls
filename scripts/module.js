/**
 * DMM Group Rolls: the GM's Request Roll dialog and the roll card it posts.
 */
import { MODULE_ID } from './constants.js';
import { registerRollRequests, rollRequestApi } from './roll-requests.js';

registerRollRequests();

Hooks.once('ready', () => {
  game.modules.get(MODULE_ID).api = { requestRoll: rollRequestApi.open };
});
