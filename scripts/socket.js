/**
 * Players can't update a GM's chat message, so row changes from players go to
 * the active GM over the module socket. The GM checks what the sender may
 * change (see allowedPatch) and applies one change at a time per message.
 */
import { MODULE_ID, REROLL_SETTING } from './constants.js';
import { t } from './i18n.js';
import { allowedPatch, rowIndex } from './rules.js';

const CHANNEL = `module.${MODULE_ID}`;
const queues = new Map();

export function registerSocket() {
  // Foundry's server adds the sender's id, so a client can't claim to be someone else.
  game.socket.on(CHANNEL, (data, senderId) => {
    if (data?.type !== 'rollRequestRow' || game.user !== game.users.activeGM) return;
    const message = game.messages.get(data.messageId);
    const user = game.users.get(senderId);
    if (message && user) applyRowChange(message, data.change, user);
  });
}

/** Whether a change can be recorded now; warns when it can't. Ask before rolling. */
export function canRecord() {
  if (game.user.isGM || game.users.activeGM) return true;
  ui.notifications.warn(t('DMMGR.CARD.Warning.GMNotConnected'));
  return false;
}

/**
 * Change one row: { side, row, actor, first?, patch: { roll?, done?, pick?, override? } }.
 * actor finds the row again if others were removed meanwhile; first marks a
 * first roll, which never replaces a result.
 * Runs here for a GM, else on the active GM's client.
 */
export function changeRow(message, change) {
  if (game.user.isGM) return applyRowChange(message, change, game.user);
  if (!canRecord()) return;
  game.socket.emit(CHANNEL, { type: 'rollRequestRow', messageId: message.id, change });
}

function applyRowChange(message, change, user) {
  return enqueue(message, () => write(message, change, user));
}

/** GM only: take one actor off the card. Queued with row changes so indexes stay right. */
export function removeRow(message, { side, row, actor }) {
  if (!game.user.isGM) return;
  return enqueue(message, async () => {
    const sides = message.system.toObject().sides;
    const index = rowIndex(sides[side]?.rows ?? [], row, actor);
    if (index < 0) return;
    sides[side].rows.splice(index, 1);
    await message.update({ 'system.sides': sides });
  });
}

function enqueue(message, task) {
  const run = (queues.get(message.id) ?? Promise.resolve()).then(task).catch(err => console.error(err));
  queues.set(message.id, run);
  return run;
}

async function write(message, change, user) {
  const sides = message.system.toObject().sides;
  const side = sides[change.side];
  const target = side?.rows[rowIndex(side.rows, change.row, change.actor)];
  if (!target) return;
  const allowed = allowedPatch(side, target, change, {
    isGM: user.isGM,
    isOwner: !!fromUuidSync(target.actor)?.testUserPermission(user, 'OWNER'),
    allowReroll: game.settings.get(MODULE_ID, REROLL_SETTING),
  });
  if (!allowed) return;
  Object.assign(target, allowed);
  await message.update({ 'system.sides': sides });
}
