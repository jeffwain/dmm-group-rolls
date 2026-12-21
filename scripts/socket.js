/**
 * Players can't update a GM's chat message, so row changes from players go to
 * the active GM over the module socket. The GM checks the sender owns the
 * row's actor (or is a GM) and applies one change at a time per message.
 */
import { MODULE_ID } from './constants.js';
import { sideOptions } from './rules.js';

const CHANNEL = `module.${MODULE_ID}`;
const queues = new Map();

export function registerSocket() {
  game.socket.on(CHANNEL, data => {
    if (data?.type !== 'rollRequestRow' || game.user !== game.users.activeGM) return;
    const message = game.messages.get(data.messageId);
    const user = game.users.get(data.userId);
    if (message && user) applyRowChange(message, data.change, user);
  });
}

/**
 * Change one row: { side, row, patch: { roll?, done?, override? } }.
 * Runs here for a GM, else on the active GM's client.
 */
export function changeRow(message, change) {
  if (game.user.isGM) return applyRowChange(message, change, game.user);
  if (!game.users.activeGM) {
    ui.notifications.warn('A GM needs to be connected to record this roll.');
    return;
  }
  game.socket.emit(CHANNEL, { type: 'rollRequestRow', messageId: message.id, userId: game.user.id, change });
}

function applyRowChange(message, change, user) {
  return enqueue(message, () => write(message, change, user));
}

/** GM only: take one actor off the card. Queued with row changes so indexes stay right. */
export function removeRow(message, { side, row }) {
  if (!game.user.isGM) return;
  return enqueue(message, async () => {
    const sides = message.system.toObject().sides;
    if (!sides[side]?.rows?.[row]) return;
    sides[side].rows.splice(row, 1);
    await message.update({ 'system.sides': sides });
  });
}

function enqueue(message, task) {
  const run = (queues.get(message.id) ?? Promise.resolve()).then(task).catch(err => console.error(err));
  queues.set(message.id, run);
  return run;
}

async function write(message, { side, row, patch }, user) {
  const sides = message.system.toObject().sides;
  const target = sides[side]?.rows?.[row];
  if (!target) return;
  const allowed = {};
  if ('override' in patch && user.isGM) allowed.override = patch.override;
  const actor = fromUuidSync(target.actor);
  const owns = user.isGM || actor?.testUserPermission(user, 'OWNER');
  if (owns) {
    if ('roll' in patch) allowed.roll = patch.roll;
    if ('done' in patch) allowed.done = patch.done;
    if ('pick' in patch && (patch.pick === '' || sideOptions(sides[side]).includes(patch.pick))) allowed.pick = patch.pick;
  }
  if (foundry.utils.isEmpty(allowed)) return;
  Object.assign(target, allowed);
  await message.update({ 'system.sides': sides });
}
