/**
 * Players can't update a GM's chat message, so their changes go through the active GM.
 * Changes are queued per message so that two at once don't overwrite each other.
 */
import { MODULE_ID, REROLL_SETTING } from './constants.js';
import { t } from './i18n.js';
import { allowedPatch } from './rules/permissions.js';

const CHANNEL = `module.${MODULE_ID}`;
const queues = new Map();

export function registerSocket() {
  // Foundry's server adds the senderId, so it can't be faked.
  game.socket.on(CHANNEL, (data, senderId) => {
    if (data?.type !== 'rollRequestRow' || game.user !== game.users.activeGM) return;
    const message = game.messages.get(data.messageId);
    const user = game.users.get(senderId);
    if (message && user) applyRowChange(message, data.change, user);
  });
}

/** Check before rolling, otherwise the dice go nowhere. */
export function canRecord() {
  if (game.user.isGM || game.users.activeGM) return true;
  ui.notifications.warn(t('DMMGR.CARD.Warning.GMNotConnected'));
  return false;
}

/** @param change  `{ side, row, actor, first?, patch: { roll?, done?, pick?, override? } }` */
export function changeRow(message, change) {
  if (game.user.isGM) return applyRowChange(message, change, game.user);
  if (!canRecord()) return;
  game.socket.emit(CHANNEL, { type: 'rollRequestRow', messageId: message.id, change });
}

/** Rows can move if one above was removed, so fall back to finding the actor. */
export function rowIndex(rows, index, actor) {
  if (!actor || rows[index]?.actor === actor) return rows[index] ? index : -1;
  return rows.findIndex(row => row.actor === actor);
}

function applyRowChange(message, change, user) {
  return enqueue(message, () => write(message, change, user));
}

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
