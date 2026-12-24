/** How rolls are named, from preset labels to the heading on the card. */
import { OTHERS, toolLabel } from './catalog.js';
import { t } from './i18n.js';
import { canHideType, effectiveDc, hasAbilityChoice, parsePick } from './rules/picks.js';

/** orList in pieces so we can style the names without the commas. */
export function orParts(names) {
  return game.i18n.getListFormatter({ style: 'long', type: 'disjunction' }).formatToParts(names)
    .map(({ type, value }) => ({ text: value, name: type === 'element' }));
}

/** "Arcana, Investigation, or History" */
export function orList(names) {
  return orParts(names).map(part => part.text).join('');
}

/** "Milton & Eset", "Milton, Eset +2" */
export function whoLabel(names) {
  const [first, second, ...rest] = names.map(name => String(name).split(' ')[0]);
  if (!second) return first ?? '';
  if (rest.length) return t('DMMGR.ACTORS.Names.More', { first, second, count: rest.length });
  return game.i18n.getListFormatter({ style: 'short', type: 'conjunction' }).format([first, second]);
}

export function pickName(pick) {
  const { kind, key } = parsePick(pick);
  if (kind === 'skill') return CONFIG.DND5E.skills[key]?.label ?? key;
  if (kind === 'tool') return toolLabel(key);
  if (kind === 'save' || kind === 'check') return CONFIG.DND5E.abilities[key]?.label ?? key;
  const other = kind === 'other' && OTHERS.find(o => o.key === key);
  return other ? t(other.label) : key;
}

/** Skills and tools are checks too. The Other row's names already say what they are. */
function kindOf(pick) {
  const { kind } = parsePick(pick);
  if (kind === 'other') return '';
  return ['save', 'dice'].includes(kind) ? kind : 'check';
}

const TITLES = {
  check: 'DND5E.ABILITY.Configure.CheckLabel',
  save: 'DND5E.SavePromptTitle',
  dice: 'DMMGR.ROLL.Name.Dice',
};

function withKind(name, kind) {
  // dnd5e's titles use {ability}, ours use {name}.
  return kind ? t(TITLES[kind], { name, ability: name }) : name;
}

/** "Deception (INT)" */
export function nameWithAbility(pick, ability) {
  const name = pickName(pick);
  if (!ability || !hasAbilityChoice([pick])) return name;
  const abbreviation = CONFIG.DND5E.abilities[ability]?.abbreviation ?? ability;
  return t('DMMGR.ROLL.Name.WithAbility', { name, ability: abbreviation.toUpperCase() });
}

/** "Deception (INT) Check", "Dexterity Saving Throw", "Initiative" */
export function pickTitle(pick, ability) {
  return withKind(nameWithAbility(pick, ability), kindOf(pick));
}

const sameKind = picks => new Set(picks.map(kindOf)).size === 1;

/** "History", or "Dexterity Saving Throw" when it's next to a different kind of roll. */
export function optionLabel(pick, picks) {
  return sameKind(picks) ? pickName(pick) : pickTitle(pick, null);
}

/** Options of the same kind share it: "Arcana or History" + check. */
export function optionsName(picks) {
  const names = picks.map(pick => optionLabel(pick, picks));
  return { name: orList(names), names, kind: sameKind(picks) ? kindOf(picks[0]) : '' };
}

export function optionsTitle(picks, ability) {
  if (picks.length === 1) return pickTitle(picks[0], ability);
  const { name, kind } = optionsName(picks);
  return withKind(name, kind);
}

/** "Roll an Arcana Check", but "Roll a DC 15 Arcana Check" */
export function rollLead(name, hasDc) {
  const startsWithVowel = /^[aeiou]/i.test(name);
  return t(startsWithVowel && !hasDc ? 'DMMGR.ROLL.Lead.RollAn' : 'DMMGR.ROLL.Lead.RollA');
}

export function contestLead(index) {
  return t(index === 0 ? 'DMMGR.ROLL.Lead.RollOff' : 'DMMGR.ROLL.Lead.Versus');
}

/**
 * The top line of the card, e.g. "Roll a DC 15 Perception Check", "Roll 2d8 at DC 12".
 * The GM still sees anything hidden from players, marked `hidden` so we can grey it out.
 */
export function cardHeading({ picks, ability = null, dc = null, showDc = false, hideType = false, lead = null, isGM = false }) {
  // Death saves are always DC 10, no need to say it.
  const hasOwnDc = Number.isFinite(dc) && effectiveDc(picks[0], null) == null;
  const dcShown = hasOwnDc && (isGM || showDc);
  const typeHidden = hideType && canHideType(picks);

  const namePart = (text, hidden = false) => ({ kind: 'name', text, hidden, tooltip: hidden ? t('DMMGR.ROLL.TypeHidden.Tooltip') : '' });
  const dcParts = key => (dcShown ? [{ kind: 'dc', text: t(key, { dc }), hidden: !showDc, tooltip: t('DMMGR.REQUEST.DC.Hidden') }] : []);
  const formulaHeading = formula => ({ lead: lead ?? t('DND5E.Roll'), parts: [namePart(formula), ...dcParts('DMMGR.ROLL.DC.At')] });

  if (typeHidden && !isGM) {
    return dcShown ? formulaHeading('1d20') : { lead: lead ?? t('DMMGR.ROLL.Lead.RollA'), parts: [namePart('d20')] };
  }
  const { kind, key } = parsePick(picks[0]);
  if (kind === 'dice' && picks.length === 1) return formulaHeading(key);

  return {
    lead: lead ?? rollLead(optionsName(picks).name, dcShown),
    parts: [...dcParts('DMMGR.ROLL.DC.Value'), namePart(optionsTitle(picks, ability), typeHidden)],
  };
}
