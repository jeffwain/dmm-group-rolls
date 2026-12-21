/**
 * What can be requested, read from dnd5e's CONFIG so homebrew skills and
 * tools show up. Labels and default abilities only; rolling is in rolling.js.
 */
import { bestOption, orList, parsePick, signed } from './rules.js';

export const DICE = ['1d2', '1d4', '1d6', '1d8', '1d10', '1d12', '1d20', '1d100'];

/** Font Awesome icons, as Foundry and dnd5e use them. */
export const DICE_ICONS = {
  '1d2': 'fa-solid fa-coins', '1d4': 'fa-solid fa-dice-d4', '1d6': 'fa-solid fa-dice-d6',
  '1d8': 'fa-solid fa-dice-d8', '1d10': 'fa-solid fa-dice-d10', '1d12': 'fa-solid fa-dice-d12',
  '1d20': 'fa-solid fa-dice-d20', '1d100': 'fa-solid fa-percent',
};

export const OTHERS = [
  { key: 'death', label: 'Death Save', icon: 'fa-solid fa-skull' },
  { key: 'init', label: 'Initiative', icon: 'fa-solid fa-bolt' },
  { key: 'conc', label: 'Concentration', icon: 'fa-solid fa-brain' },
  { key: 'short', label: 'Short Rest', icon: 'fa-solid fa-utensils' },
  { key: 'long', label: 'Long Rest', icon: 'fa-solid fa-campground' },
];

export const ROLL_MODE_OPTIONS = [
  { key: 'public', label: 'Public', icon: 'fa-solid fa-globe' },
  { key: 'gm', label: 'Private to GM', icon: 'fa-solid fa-user-secret' },
  { key: 'blind', label: 'Blind to GM', icon: 'fa-solid fa-eye-slash' },
];

const cfg = () => CONFIG.DND5E;

export function abilities() {
  return Object.entries(cfg().abilities).map(([key, a]) => ({
    key, label: a.label, abbr: (a.abbreviation ?? key).toUpperCase(),
  }));
}

export function skills() {
  return Object.entries(cfg().skills).map(([key, s]) => ({ key, label: s.label, ability: s.ability }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function toolLabel(key) {
  return dnd5e.documents.Trait.keyLabel(key, { trait: 'tool' }) ?? key;
}

/** Every tool dnd5e knows, sorted by name. */
export function allTools() {
  return Object.entries(cfg().tools).map(([key, t]) => ({ key, label: toolLabel(key), ability: t.ability ?? 'int' }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** Tools any of these actors is proficient with. */
export function toolsOf(actors) {
  const keys = new Set();
  for (const actor of actors) {
    // Same guard as modifierFor: not every listed actor carries system data.
    for (const [key, tool] of Object.entries(actor?.system?.tools ?? {})) if (tool.value >= 1) keys.add(key);
  }
  return allTools().filter(t => keys.has(t.key));
}

export function defaultAbility(pick) {
  const { kind, key } = parsePick(pick);
  if (kind === 'skill') return cfg().skills[key]?.ability ?? 'str';
  if (kind === 'tool') return cfg().tools[key]?.ability ?? 'int';
  return null;
}

/** "Deception", "Dexterity", "Thieves' Tools", "2d6", "Death Save". */
export function pickName(pick) {
  const { kind, key } = parsePick(pick);
  if (kind === 'skill') return cfg().skills[key]?.label ?? key;
  if (kind === 'tool') return toolLabel(key);
  if (kind === 'save' || kind === 'check') return cfg().abilities[key]?.label ?? key;
  if (kind === 'dice') return key;
  return OTHERS.find(o => o.key === key)?.label ?? key;
}

/** The word after the name: "Check", "Saving Throw", "Roll" or nothing. */
export function pickKind(pick) {
  const { kind } = parsePick(pick);
  if (kind === 'save') return 'Saving Throw';
  if (kind === 'dice') return 'Roll';
  if (kind === 'other') return '';
  return 'Check';
}

/** "Deception (INT) Check", "Dexterity Saving Throw", "Death Save". */
export function pickTitle(pick, ability) {
  const { kind } = parsePick(pick);
  const name = pickName(pick);
  const withAbility = (kind === 'skill' || kind === 'tool') && ability
    ? `${name} (${(cfg().abilities[ability]?.abbreviation ?? ability).toUpperCase()})` : name;
  return [withAbility, pickKind(pick)].filter(Boolean).join(' ');
}

/**
 * Several options in one phrase. Options of one kind share it ("Arcana or
 * History", "Check"); mixed kinds each carry their own and the kind is empty.
 * One option reads as pickName and pickKind do.
 * @param {string[]} picks
 * @returns {{name: string, kind: string}}
 */
export function optionsName(picks) {
  const kinds = new Set(picks.map(pickKind));
  if (kinds.size === 1) return { name: orList(picks.map(pickName)), kind: pickKind(picks[0]) };
  return { name: orList(picks.map(p => pickTitle(p, null))), kind: '' };
}

/** One option as the card's chooser names it: "History", or "Dexterity Saving Throw" among mixed kinds. */
export function optionLabel(pick, picks) {
  return new Set(picks.map(pickKind)).size === 1 ? pickName(pick) : pickTitle(pick, null);
}

/** "Arcana, Investigation or History Check", "Perception (WIS) Check". */
export function optionsTitle(picks, ability) {
  if (picks.length === 1) return pickTitle(picks[0], ability);
  const { name, kind } = optionsName(picks);
  return [name, kind].filter(Boolean).join(' ');
}

/** The option this actor rolls best, each with the actor's own ability. */
export function bestOptionFor(actor, picks) {
  return bestOption(picks, p => modifierFor(actor, p, null));
}

/**
 * The actor's modifier for a pick, as the sheet would show it, or null.
 * A skill or tool rolled with another ability swaps that ability's modifier in.
 */
export function modifierFor(actor, pick, ability) {
  const sys = actor?.system;
  if (!sys?.abilities) return null;
  const { kind, key } = parsePick(pick);
  const mod = k => sys.abilities[k]?.mod ?? 0;
  if (kind === 'save') return sys.abilities[key]?.save?.value ?? mod(key);
  if (kind === 'check') return mod(key);
  if (kind === 'skill') {
    const skill = sys.skills?.[key];
    if (!skill) return null;
    return (skill.total ?? 0) - mod(skill.ability) + mod(ability ?? skill.ability);
  }
  if (kind === 'tool') {
    const tool = sys.tools?.[key];
    const a = ability ?? tool?.ability ?? defaultAbility(pick);
    return tool ? (tool.total ?? 0) - mod(tool.ability) + mod(a) : mod(a);
  }
  if (kind === 'other' && key === 'init') return sys.attributes?.init?.total ?? null;
  if (kind === 'other' && key === 'conc') return sys.attributes?.concentration?.save ?? sys.abilities.con?.save?.value ?? null;
  return null;
}

export function modifierLabel(actor, pick, ability) {
  return signed(modifierFor(actor, pick, ability));
}
