/**
 * What can be requested, read from dnd5e's CONFIG so homebrew skills and
 * tools show up. Labels and default abilities only; rolling is in rolling.js.
 */
import { t } from './i18n.js';
import { article, bestOption, canHideType, effectiveDc, isDeathPick, parsePick, signed } from './rules.js';

export const DICE = ['1d2', '1d4', '1d6', '1d8', '1d10', '1d12', '1d20', '1d100'];

/** Font Awesome icons, as Foundry and dnd5e use them. */
export const DICE_ICONS = {
  '1d2': 'fa-solid fa-coins', '1d4': 'fa-solid fa-dice-d4', '1d6': 'fa-solid fa-dice-d6',
  '1d8': 'fa-solid fa-dice-d8', '1d10': 'fa-solid fa-dice-d10', '1d12': 'fa-solid fa-dice-d12',
  '1d20': 'fa-solid fa-dice-d20', '1d100': 'fa-solid fa-percent',
};

export const OTHERS = [
  { key: 'death', label: 'DND5E.DeathSavingThrow', icon: 'fa-solid fa-skull' },
  { key: 'init', label: 'DND5E.Initiative', icon: 'fa-solid fa-bolt' },
  { key: 'conc', label: 'DND5E.Concentration', icon: 'fa-solid fa-brain' },
  { key: 'short', label: 'DND5E.REST.Short.Label', icon: 'fa-solid fa-utensils' },
  { key: 'long', label: 'DND5E.REST.Long.Label', icon: 'fa-solid fa-campground' },
];

export const ROLL_MODE_OPTIONS = [
  { key: 'public', label: 'DND5E.Public', icon: 'fa-solid fa-globe' },
  { key: 'gm', label: 'CHAT.MODES.gm', icon: 'fa-solid fa-user-secret' },
  { key: 'blind', label: 'CHAT.MODES.blind', icon: 'fa-solid fa-eye-slash' },
];

const cfg = () => CONFIG.DND5E;

/** "Arcana", "Arcana or History", "Arcana, Investigation, or History". */
export function orList(names) {
  return orParts(names).map(p => p.text).join('');
}

/** orList in pieces, so the names can be styled apart from the commas and "or". */
export function orParts(names) {
  return game.i18n.getListFormatter({ style: 'long', type: 'disjunction' }).formatToParts(names)
    .map(({ type, value }) => ({ text: value, name: type === 'element' }));
}

/** A short "Who" label for a contest side: "Milton & Eset", "Milton, Eset +2". */
export function whoLabel(names) {
  const [first, second, ...rest] = names.map(n => String(n).split(' ')[0]);
  if (!second) return first ?? '';
  if (rest.length) return t('DMMGR.ACTORS.Names.More', { first, second, count: rest.length });
  return game.i18n.getListFormatter({ style: 'short', type: 'conjunction' }).format([first, second]);
}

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
  const other = OTHERS.find(o => o.key === key);
  return other ? t(other.label) : key;
}

/** What the pick is called after its name: a check, a save, a dice roll, or '' for nothing. */
export function pickKind(pick) {
  const { kind } = parsePick(pick);
  if (kind === 'other') return '';
  return ['save', 'dice'].includes(kind) ? kind : 'check';
}

const KIND_NAMES = { check: 'DND5E.ABILITY.Configure.CheckLabel', save: 'DND5E.SavePromptTitle', dice: 'DMMGR.ROLL.Name.Dice' };
/** dnd5e's own titles name an {ability}; ours a {name}. */
const withKind = (name, kind) => (kind ? t(KIND_NAMES[kind], { name, ability: name }) : name);

/** "Deception (INT)" for a skill or tool with an ability chosen, else just its name. */
export function nameWithAbility(pick, ability) {
  const { kind } = parsePick(pick);
  const name = pickName(pick);
  if (!ability || !['skill', 'tool'].includes(kind)) return name;
  return t('DMMGR.ROLL.Name.WithAbility', { name, ability: (cfg().abilities[ability]?.abbreviation ?? ability).toUpperCase() });
}

/** "Deception (INT) Check", "Dexterity Saving Throw", "Death Save". */
export function pickTitle(pick, ability) {
  return withKind(nameWithAbility(pick, ability), pickKind(pick));
}

/**
 * Several options in one phrase. Options of one kind share it ("Arcana or
 * History", check); mixed kinds each carry their own and the kind is empty.
 * One option reads as pickName and pickKind do.
 * @param {string[]} picks
 * @returns {{name: string, names: string[], kind: string}}
 */
export function optionsName(picks) {
  const kinds = new Set(picks.map(pickKind));
  const names = kinds.size === 1 ? picks.map(pickName) : picks.map(p => pickTitle(p, null));
  return { name: orList(names), names, kind: kinds.size === 1 ? pickKind(picks[0]) : '' };
}

/** One option as the card's chooser names it: "History", or "Dexterity Saving Throw" among mixed kinds. */
export function optionLabel(pick, picks) {
  return new Set(picks.map(pickKind)).size === 1 ? pickName(pick) : pickTitle(pick, null);
}

/** "Arcana, Investigation or History Check", "Perception (WIS) Check". */
export function optionsTitle(picks, ability) {
  if (picks.length === 1) return pickTitle(picks[0], ability);
  const { name, kind } = optionsName(picks);
  return withKind(name, kind);
}

/** "Roll a" or "Roll an" before a name; with a DC between them it's "Roll a DC 15 …". */
export function rollLead(name, hasDc) {
  return t(!hasDc && article(name) === 'an' ? 'DMMGR.ROLL.Lead.RollAn' : 'DMMGR.ROLL.Lead.RollA');
}

/** A contest side's lead: "Roll off" for the first, "vs" for the second. */
export function contestLead(index) {
  return t(index === 0 ? 'DMMGR.ROLL.Lead.RollOff' : 'DMMGR.ROLL.Lead.Versus');
}

/**
 * The top line of a card side: a lead, then the name and DC in reading order.
 * "Roll a DC 15 Perception Check", "Roll 2d8 at DC 12", and with the type
 * hidden from players, "Roll 1d20 at DC 15" or "Roll a d20".
 * The GM sees what's hidden from players, flagged `hidden` to grey it out.
 * A death save's DC 10 and rests' lack of one aren't shown.
 * @param {{picks: string[], ability?: string|null, dc?: number|null, showDc?: boolean,
 *   hideType?: boolean, lead?: string|null, isGM?: boolean}} side
 *   lead: a contest's "Roll off" or "vs" in place of "Roll".
 * @returns {{lead: string, parts: {kind: 'name'|'dc', text: string, hidden: boolean, tooltip: string}[]}}
 */
export function cardHeading({ picks, ability = null, dc = null, showDc = false, hideType = false, lead = null, isGM = false }) {
  const pick = picks[0];
  const ownDc = Number.isFinite(dc) && effectiveDc(pick, null) == null ? dc : null;
  const dcShown = ownDc != null && (isGM || showDc);
  const dcHidden = !showDc;
  const typeHidden = hideType && canHideType(picks);
  const { kind, key } = parsePick(pick);
  const dcTip = t('DMMGR.REQUEST.DC.Hidden');
  const atDc = () => ({ kind: 'dc', text: t('DMMGR.ROLL.DC.At', { dc: ownDc }), hidden: dcHidden, tooltip: dcTip });

  if (typeHidden && !isGM) {
    return dcShown
      ? { lead: lead ?? t('DND5E.Roll'), parts: [{ kind: 'name', text: '1d20', hidden: false, tooltip: '' }, atDc()] }
      : { lead: lead ?? t('DMMGR.ROLL.Lead.RollA'), parts: [{ kind: 'name', text: 'd20', hidden: false, tooltip: '' }] };
  }
  if (kind === 'dice' && picks.length === 1) {
    return { lead: lead ?? t('DND5E.Roll'), parts: [{ kind: 'name', text: key, hidden: false, tooltip: '' }, ...(dcShown ? [atDc()] : [])] };
  }
  const name = { kind: 'name', text: optionsTitle(picks, ability), hidden: typeHidden, tooltip: t('DMMGR.ROLL.TypeHidden.Tooltip') };
  return {
    lead: lead ?? rollLead(optionsName(picks).name, dcShown),
    parts: [...(dcShown ? [{ kind: 'dc', text: t('DMMGR.ROLL.DC.Value', { dc: ownDc }), hidden: dcHidden, tooltip: dcTip }] : []), name],
  };
}

/**
 * Whether dnd5e can roll this pick for the actor. Goes by the actor's data
 * more than its type: groups have no abilities, vehicles no skills or tools.
 */
export function canRoll(actor, pick) {
  const { kind, key } = parsePick(pick);
  const sys = actor?.system;
  switch (kind) {
    case 'dice': return true;
    case 'save':
    case 'check': return !!sys?.abilities?.[key];
    case 'skill': return !!sys?.skills?.[key];
    // Tools hold only the actor's own; anyone with the list can roll the rest.
    case 'tool': return !!sys?.tools;
  }
  if (key === 'death') return !!sys?.attributes?.death;
  if (key === 'init') return !!sys?.attributes?.init;
  if (key === 'conc') return !!sys?.attributes?.concentration;
  // Rests are for characters and NPCs.
  return !!sys?.isCreature;
}

/** Whether the pick is a death save this actor doesn't need: dnd5e won't roll one above 0 HP. */
export function notDowned(actor, pick) {
  return isDeathPick(pick) && canRoll(actor, pick) && actor.system.attributes.hp?.value > 0;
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
