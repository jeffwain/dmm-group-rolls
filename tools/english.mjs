/** For tests: the real languages/en.json behind a stand-in for Foundry's game.i18n. */
import { readFileSync } from 'node:fs';

/** The Foundry and dnd5e texts we use in place of our own, copied from their en.json files. */
export const BORROWED = new Map(Object.entries({
  'CHAT.MODES.blind': 'Blind to Gamemasters',
  'CHAT.MODES.gm': 'Private to Gamemasters',
  'CHAT.RollVisibility': 'Roll Visibility',
  'COMBAT.RollAll': 'Roll All',
  'COMBAT.RollNPC': 'Roll NPCs',
  'COMMON.Cancel': 'Cancel',
  'COMMON.No': 'No',
  'COMMON.None': 'None',
  'COMMON.Unknown': 'Unknown',
  'COMMON.Yes': 'Yes',
  'DICE.CONFIG.Label': 'Dice',
  'DND5E.ABILITY.Configure.CheckLabel': '{ability} Check',
  'DND5E.AbbreviationDC': 'DC',
  'DND5E.Ability': 'Ability',
  'DND5E.ActionOther': 'Other',
  'DND5E.Advantage': 'Advantage',
  'DND5E.CHECK.Title': 'Check',
  'DND5E.Concentration': 'Concentration',
  'DND5E.DeathSavingThrow': 'Death Saving Throw',
  'DND5E.Disadvantage': 'Disadvantage',
  'DND5E.Group.Member.other': 'Members',
  'DND5E.Group.TypeParty': 'Party',
  'DND5E.Initiative': 'Initiative',
  'DND5E.Public': 'Public',
  'DND5E.REST.Long.Label': 'Long Rest',
  'DND5E.REST.Request.Label': 'Rest Request',
  'DND5E.REST.Short.Label': 'Short Rest',
  'DND5E.ROLL.Description.type': 'Roll Type',
  'DND5E.Roll': 'Roll',
  'DND5E.SavePromptTitle': '{ability} Saving Throw',
  'DND5E.SavingThrow': 'Saving Throw',
  'DND5E.SavingThrowShort': 'Save',
  'DND5E.Skill': 'Skill',
  'DND5E.TRANSFORM.Preset.Label': 'Presets',
  'DND5E.Type': 'Type',
  'DND5E.VEHICLE.Crew.Label': 'Crew',
  'DND5E.VEHICLE.Crew.Passengers': 'Passengers',
  'DOCUMENT.Actors': 'Actors',
  'EDITOR.DND5E.Inline.RequestRoll': 'Request Roll',
  'EDITOR.DND5E.Inline.RollRequest': 'Roll Request',
  'SETTINGS.DND5E.VISIBILITY.Name': 'Visibility',
  'SETTINGS.UI.ACTIONS.Reset': 'Reset',
  'SIDEBAR.Search': 'Search {types}',
  'TABLE.Result': 'Result',
  'TYPES.Item.tool': 'Tool',
}));

const flatten = (value, path) => (typeof value === 'string'
  ? [[path, value]] : Object.entries(value).flatMap(([k, v]) => flatten(v, path ? `${path}.${k}` : k)));

export const ENGLISH = new Map(flatten(JSON.parse(readFileSync(new URL('../languages/en.json', import.meta.url), 'utf8')), ''));

const localize = key => {
  const text = ENGLISH.get(key) ?? BORROWED.get(key);
  if (text === undefined) throw new Error(`No text for ${key}`);
  return text;
};

export const i18n = {
  lang: 'en',
  has: key => ENGLISH.has(key) || BORROWED.has(key),
  getListFormatter: options => new Intl.ListFormat('en', options),
  localize,
  format: (key, data) => localize(key).replace(/\{(\w+)\}/g, (match, name) => {
    if (!(name in data)) throw new Error(`${key} needs a value for ${match}`);
    return data[name];
  }),
};
