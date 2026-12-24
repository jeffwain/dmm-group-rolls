/** What can be rolled and by whom. Read from dnd5e's CONFIG so homebrew skills and tools show up. */
import { isDeathPick, parsePick } from './rules/picks.js';

export const DICE = [
  { key: '1d2', icon: 'fa-solid fa-coins' },
  { key: '1d4', icon: 'fa-solid fa-dice-d4' },
  { key: '1d6', icon: 'fa-solid fa-dice-d6' },
  { key: '1d8', icon: 'fa-solid fa-dice-d8' },
  { key: '1d10', icon: 'fa-solid fa-dice-d10' },
  { key: '1d12', icon: 'fa-solid fa-dice-d12' },
  { key: '1d20', icon: 'fa-solid fa-dice-d20' },
  { key: '1d100', icon: 'fa-solid fa-percent' },
];

export const OTHERS = [
  { key: 'death', label: 'DND5E.DeathSavingThrow', icon: 'fa-solid fa-skull' },
  { key: 'init', label: 'DND5E.Initiative', icon: 'fa-solid fa-bolt' },
  { key: 'conc', label: 'DND5E.Concentration', icon: 'fa-solid fa-brain' },
  { key: 'short', label: 'DND5E.REST.Short.Label', icon: 'fa-solid fa-utensils' },
  { key: 'long', label: 'DND5E.REST.Long.Label', icon: 'fa-solid fa-campground' },
];

const byLabel = (a, b) => a.label.localeCompare(b.label);

export function abilities() {
  return Object.entries(CONFIG.DND5E.abilities).map(([key, { label }]) => ({ key, label }));
}

export function skills() {
  return Object.entries(CONFIG.DND5E.skills).map(([key, { label }]) => ({ key, label })).sort(byLabel);
}

export function toolLabel(key) {
  return dnd5e.documents.Trait.keyLabel(key, { trait: 'tool' }) ?? key;
}

export function allTools() {
  return Object.keys(CONFIG.DND5E.tools).map(key => ({ key, label: toolLabel(key) })).sort(byLabel);
}

export function proficientTools(actors) {
  const keys = new Set();
  for (const actor of actors) {
    // Not every actor type has system data.
    for (const [key, tool] of Object.entries(actor?.system?.tools ?? {})) if (tool.value >= 1) keys.add(key);
  }
  return allTools().filter(tool => keys.has(tool.key));
}

export function defaultAbility(pick) {
  const { kind, key } = parsePick(pick);
  if (kind === 'skill') return CONFIG.DND5E.skills[key]?.ability ?? 'str';
  if (kind === 'tool') return CONFIG.DND5E.tools[key]?.ability ?? 'int';
  return null;
}

/** Checks the actor's data since groups have no abilities, and vehicles have no skills or tools. */
export function canRoll(actor, pick) {
  const { kind, key } = parsePick(pick);
  const system = actor?.system;
  switch (kind) {
    case 'dice': return true;
    case 'save':
    case 'check': return !!system?.abilities?.[key];
    case 'skill': return !!system?.skills?.[key];
    // An actor's tools are only the ones they have, but they can still roll the rest.
    case 'tool': return !!system?.tools;
  }
  if (key === 'death') return !!system?.attributes?.death;
  if (key === 'init') return !!system?.attributes?.init;
  if (key === 'conc') return !!system?.attributes?.concentration;
  return !!system?.isCreature;
}

/** dnd5e won't roll a death save above 0 HP. */
export function notDowned(actor, pick) {
  return isDeathPick(pick) && canRoll(actor, pick) && actor.system.attributes.hp?.value > 0;
}

/** Same number the sheet shows. A swapped ability replaces the original's modifier. */
export function modifierFor(actor, pick, ability) {
  const system = actor?.system;
  if (!system?.abilities) return null;
  const { kind, key } = parsePick(pick);
  const mod = k => system.abilities[k]?.mod ?? 0;
  const swapAbility = ({ total, ability: original }, chosen) => (total ?? 0) - mod(original) + mod(chosen);

  if (kind === 'save') return system.abilities[key]?.save?.value ?? mod(key);
  if (kind === 'check') return mod(key);
  if (kind === 'skill') {
    const skill = system.skills?.[key];
    return skill ? swapAbility(skill, ability ?? skill.ability) : null;
  }
  if (kind === 'tool') {
    const tool = system.tools?.[key];
    const chosen = ability ?? tool?.ability ?? defaultAbility(pick);
    return tool ? swapAbility(tool, chosen) : mod(chosen);
  }
  if (pick === 'other:init') return system.attributes?.init?.total ?? null;
  if (pick === 'other:conc') return system.attributes?.concentration?.save ?? system.abilities.con?.save?.value ?? null;
  return null;
}

/** First one wins a tie. */
export function highestOption(options, modifierOf) {
  let best = options[0];
  let bestModifier = null;
  for (const option of options) {
    const modifier = modifierOf(option);
    if (modifier == null || (bestModifier != null && modifier <= bestModifier)) continue;
    best = option;
    bestModifier = modifier;
  }
  return best;
}

export function bestOptionFor(actor, picks) {
  return highestOption(picks, pick => modifierFor(actor, pick, null));
}

export function modifierLabel(actor, pick, ability) {
  const modifier = modifierFor(actor, pick, ability);
  if (!Number.isFinite(modifier)) return '';
  // A real minus sign lines up with the plus.
  return modifier < 0 ? `\u2212${Math.abs(modifier)}` : `+${modifier}`;
}
