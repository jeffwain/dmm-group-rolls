/**
 * Rests go through dnd5e: its request card in place of ours, and its own
 * dialogs, so its rest rules and settings all apply.
 */
import { MODULE_ID } from './constants.js';
import { t } from './i18n.js';

/**
 * Post the rest request dnd5e posts for a group, for any actors.
 * @param {Actor[]} actors
 * @param {'short'|'long'} type
 * @param {string} note
 * @returns {Promise<ChatMessage|undefined>}
 */
export async function postRestRequest(actors, type, note) {
  const rest = CONFIG.DND5E.restTypes[type];
  const newDay = rest.newDay === true;
  const duration = rest.duration[game.settings.get('dnd5e', 'restVariant')];
  return ChatMessage.implementation.create({
    type: 'request',
    speaker: { alias: t('DND5E.REST.Request.Label') },
    flavor: actors[0].createRestFlavor({ type, duration, newDay }),
    content: note ? `<p>${foundry.utils.escapeHTML(note)}</p>` : '',
    system: {
      button: { icon: rest.icon ?? 'fa-solid fa-bed', label: rest.label },
      data: { newDay, recoverTemp: rest.recoverTemp === true, recoverTempMax: rest.recoverTempMax === true, type },
      handler: 'rest',
      targets: actors.map(a => ({ actor: a.uuid })),
    },
  });
}

/** Rest these actors one at a time, as pressing their buttons on the request would. */
export async function restNow(message, actors) {
  for (const actor of actors) {
    try {
      await CONFIG.DND5E.requests.rest(actor, message, message.system.data);
    } catch (err) {
      console.error(`${MODULE_ID} | Couldn't rest ${actor.name}`, err);
    }
  }
}
