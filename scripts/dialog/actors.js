/** Picking who rolls, including swapping a group, encounter or vehicle for the actors in it. */
import { canRoll } from '../catalog.js';
import { t } from '../i18n.js';
import { orList, orParts } from '../wording.js';

const MEMBERS = { part: 'members', label: 'DND5E.Group.Member.other', word: 'DMMGR.ACTORS.Swap.Members' };

/** Actors that hold other actors. `word` is the part's name mid-sentence. */
export const HOLDERS = {
  vehicle: {
    icon: 'fa-solid fa-sailboat',
    tooltip: 'DMMGR.ACTORS.Action.AddCrewAndPassengers',
    parts: [
      { part: 'crew', label: 'DND5E.VEHICLE.Crew.Label', word: 'DMMGR.ACTORS.Swap.Crew', icon: 'fa-solid fa-user-group' },
      { part: 'passengers', label: 'DND5E.VEHICLE.Crew.Passengers', word: 'DMMGR.ACTORS.Swap.Passengers', icon: 'fa-solid fa-suitcase' },
    ],
  },
  group: {
    icon: 'fa-solid fa-people-group',
    tooltip: 'DMMGR.ACTORS.Action.AddGroupMembers',
    parts: [{ ...MEMBERS, icon: 'fa-solid fa-people-group' }],
  },
  encounter: {
    icon: 'fa-solid fa-dragon',
    tooltip: 'DMMGR.ACTORS.Action.AddEncounterMembers',
    parts: [{ ...MEMBERS, icon: 'fa-solid fa-dragon' }],
  },
};

export const GROUP_BUTTONS = [
  { group: 'pinned', icon: 'fa-solid fa-star', label: 'DMMGR.ACTORS.Selection.Pinned', aria: 'DMMGR.ACTORS.Action.SelectPinned' },
  { group: 'players', icon: 'fa-solid fa-user', label: 'DMMGR.ACTORS.Selection.Players', aria: 'DMMGR.ACTORS.Action.SelectPlayers' },
  { group: 'party', icon: 'fa-solid fa-users', label: 'DND5E.Group.TypeParty', aria: 'DMMGR.ACTORS.Action.SelectParty' },
  { group: 'tokens', icon: 'fa-solid fa-crosshairs', label: 'DMMGR.ACTORS.Selection.Tokens', aria: 'DMMGR.ACTORS.Action.SelectTokens' },
  { group: 'none', icon: 'fa-solid fa-xmark', label: 'DMMGR.ACTORS.Selection.Clear', aria: 'DMMGR.ACTORS.Action.ClearSelection' },
];

/** Skips any that have been deleted. */
export const findActors = uuids => [...uuids].map(uuid => fromUuidSync(uuid)).filter(Boolean);

export const selectedTokenActors = () => canvas.tokens?.controlled.map(token => token.actor).filter(Boolean) ?? [];

export function actorsInGroup(group, pins) {
  switch (group) {
    case 'pinned': return findActors(pins);
    case 'players': return game.users.filter(user => user.active && !user.isGM && user.character).map(user => user.character);
    case 'party': return game.actors.party?.system.members.map(member => member.actor).filter(Boolean) ?? [];
    case 'tokens': return selectedTokenActors();
    default: return [];
  }
}

/** Pins, then the scene's tokens, then anyone we've added from a button or preset. */
export function listedActors(pins, extra) {
  const onScene = [...(canvas.scene?.tokens ?? [])].map(token => token.actor).filter(Boolean);
  const actors = [...findActors(pins), ...onScene, ...findActors(extra)];
  return [...new Map(actors.map(actor => [actor.uuid, actor])).values()];
}

/** Selected actors stay in the order they were picked, so a new one lands at the bottom of them. */
export function orderActors(listed, { sel, pins }) {
  const rest = listed.filter(uuid => !sel.includes(uuid));
  return [
    ...sel.filter(uuid => listed.includes(uuid)),
    ...rest.filter(uuid => pins.includes(uuid)),
    ...rest.filter(uuid => !pins.includes(uuid)),
  ];
}

/** Groups list actors, but encounters and vehicles list UUIDs. Compendium actors can't roll, so skip them. */
export function membersIn(holder, part) {
  const system = holder.system;
  const members = part === 'members'
    ? (system?.members ?? []).map(member => member.actor ?? fromUuidSync(member.uuid))
    : (system?.[part]?.value ?? []).map(uuid => fromUuidSync(uuid));
  return [...new Set(members)].filter(actor => actor?.documentName === 'Actor' && !actor.pack);
}

export function partButtons(actor) {
  const parts = HOLDERS[actor.type]?.parts ?? [];
  return parts.map(part => ({ ...part, count: membersIn(actor, part.part).length }));
}

export function swapForMembers(sel, holder, members) {
  return [...new Set([...sel.filter(uuid => uuid !== holder), ...members])];
}

/** "Not available for The Party", or '' if everyone can roll it. */
export function whoCantRoll(actors, pick) {
  const names = actors.filter(actor => !canRoll(actor, pick)).map(actor => actor.name);
  return names.length ? t('DMMGR.REQUEST.Warning.NotAvailable', { names: orList(names) }) : '';
}

/** Selected groups, encounters and vehicles that can't roll what's picked. */
export function stuckHolders({ sel, picks }) {
  return findActors(sel).filter(actor => HOLDERS[actor.type] && picks.some(pick => !canRoll(actor, pick)));
}

/** "Did you want to add members or crew instead?" in pieces, so the parts can be buttons. */
export function swapSuggestion(side) {
  const partByWord = new Map();
  for (const holder of stuckHolders(side)) {
    for (const { part, word, count } of partButtons(holder)) if (count) partByWord.set(t(word), part);
  }
  if (!partByWord.size) return null;

  // Translations can put the list anywhere, so split the text around it.
  const [before, after = ''] = t('DMMGR.ACTORS.Swap.Text', { parts: '\n' }).split('\n');
  const list = orParts([...partByWord.keys()]).map(({ text, name }) => ({ text, part: name ? partByWord.get(text) : null }));
  return [{ text: before, part: null }, ...list, { text: after, part: null }];
}
