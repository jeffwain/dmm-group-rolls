/** Rests use dnd5e's own request card and dialogs so that its rest rules still apply. */
import { MODULE_ID } from './constants.js';
import { t } from './i18n.js';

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

export async function restNow(message, actors) {
  for (const actor of actors) {
    try {
      await CONFIG.DND5E.requests.rest(actor, message, message.system.data);
    } catch (err) {
      console.error(`${MODULE_ID} | Couldn't rest ${actor.name}`, err);
    }
  }
}
