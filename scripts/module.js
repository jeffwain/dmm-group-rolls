import { MODULE_ID } from './constants.js';
import { RollRequestApp } from './dialog/request-app.js';
import { registerRollRequests } from './roll-requests.js';

registerRollRequests();

Hooks.once('ready', () => {
  game.modules.get(MODULE_ID).api = { requestRoll: () => RollRequestApp.open() };
});
