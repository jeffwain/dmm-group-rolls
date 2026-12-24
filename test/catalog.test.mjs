import { test } from 'node:test';
import assert from 'node:assert/strict';
import { i18n } from '../tools/english.mjs';

globalThis.game = { i18n };
// catalog.js reads dnd5e's CONFIG and Trait labels; stand in for both.
globalThis.CONFIG = { DND5E: {
  tools: { alchemist: { ability: 'int' }, thief: { ability: 'dex' } },
  skills: { prc: { label: 'Perception', ability: 'wis' }, arc: { label: 'Arcana', ability: 'int' } },
  abilities: { wis: { label: 'Wisdom', abbreviation: 'wis' }, dex: { label: 'Dexterity', abbreviation: 'dex' } },
} };
globalThis.dnd5e = { documents: { Trait: { keyLabel: key => ({ alchemist: "Alchemist's Supplies", thief: "Thieves' Tools" })[key] } } };
const { canRoll, highestOption, notDowned, proficientTools } = await import('../scripts/catalog.js');
const { cardHeading, orList, orParts, whoLabel } = await import('../scripts/wording.js');

test('proficientTools lists tools any selected actor is proficient with', () => {
  const rogue = { system: { tools: { thief: { value: 1 }, alchemist: { value: 0 } } } };
  assert.deepEqual(proficientTools([rogue]).map(t => t.key), ['thief']);
});

test('proficientTools skips a selected actor that has no system data', () => {
  const rogue = { system: { tools: { thief: { value: 1 } } } };
  const vehicle = { type: 'vehicle', name: 'Longship' };
  assert.deepEqual(proficientTools([vehicle, rogue]).map(t => t.key), ['thief']);
});

const PICKS = ['save:dex', 'check:dex', 'skill:prc', 'tool:thief', 'dice:2d6', 'other:death', 'other:init', 'other:conc', 'other:short', 'other:long'];
const rollable = actor => PICKS.filter(p => canRoll(actor, p));

test('canRoll: a creature can roll everything', () => {
  const rogue = { type: 'character', system: {
    isCreature: true, abilities: { dex: {} }, skills: { prc: {} }, tools: {}, attributes: { death: {}, init: {}, concentration: {} },
  } };
  assert.deepEqual(rollable(rogue), PICKS);
});

test('canRoll: a group only rolls dice', () => {
  const party = { type: 'group', system: { isGroup: true, attributes: { travel: {} }, members: [] } };
  assert.deepEqual(rollable(party), ['dice:2d6']);
});

test('canRoll: a vehicle has abilities and initiative, but no skills, tools or rests', () => {
  const ship = { type: 'vehicle', system: { isVehicle: true, abilities: { dex: {} }, attributes: { init: {} } } };
  assert.deepEqual(rollable(ship), ['save:dex', 'check:dex', 'dice:2d6', 'other:init']);
});

test('canRoll: an encounter or an actor with no system data only rolls dice', () => {
  assert.deepEqual(rollable({ type: 'encounter', system: { isGroup: true } }), ['dice:2d6']);
  assert.deepEqual(rollable({ type: 'vehicle' }), ['dice:2d6']);
});

test('notDowned: only an actor with HP left, for a death save', () => {
  const at = value => ({ system: { attributes: { death: {}, hp: { value } } } });
  assert.equal(notDowned(at(7), 'other:death'), true);
  assert.equal(notDowned(at(0), 'other:death'), false);
  assert.equal(notDowned(at(7), 'skill:prc'), false);
  // A vehicle has HP but no death saves.
  assert.equal(notDowned({ system: { attributes: { hp: { value: 7 } } } }, 'other:death'), false);
});

test('orList joins option names', () => {
  assert.equal(orList(['Arcana']), 'Arcana');
  assert.equal(orList(['Arcana', 'History']), 'Arcana or History');
  assert.equal(orList(['Arcana', 'Investigation', 'History']), 'Arcana, Investigation, or History');
});

test('orParts marks the names apart from the commas and "or"', () => {
  assert.deepEqual(orParts(['Nature', 'Perception', 'Persuasion']), [
    { text: 'Nature', name: true }, { text: ', ', name: false }, { text: 'Perception', name: true },
    { text: ', or ', name: false }, { text: 'Persuasion', name: true },
  ]);
  assert.deepEqual(orParts(['Arcana']), [{ text: 'Arcana', name: true }]);
});

test('whoLabel shortens to first names, then a count', () => {
  assert.equal(whoLabel(['Milton Murderhoof', 'Eset Bodil']), 'Milton & Eset');
  assert.equal(whoLabel(['A x', 'B y', 'C z', 'D w']), 'A, B +2');
  assert.equal(whoLabel(['Milton Murderhoof']), 'Milton');
  assert.equal(whoLabel([]), '');
});

/** A heading as the card reads it: "Roll a DC 15 Perception (WIS) Check". */
const read = side => {
  const { lead, parts } = cardHeading(side);
  return [lead, ...parts.map(p => p.text)].join(' ');
};

test('cardHeading: checks name the DC first, dice say "at DC"', () => {
  assert.equal(read({ picks: ['skill:prc'], ability: 'wis', dc: 15, showDc: true }), 'Roll a DC 15 Perception (WIS) Check');
  assert.equal(read({ picks: ['skill:prc'], ability: 'wis' }), 'Roll a Perception (WIS) Check');
  assert.equal(read({ picks: ['dice:2d8'], dc: 12, showDc: true }), 'Roll 2d8 at DC 12');
  assert.equal(read({ picks: ['dice:1d4'] }), 'Roll 1d4');
  assert.equal(read({ picks: ['skill:prc', 'skill:arc'], dc: 15, showDc: true }), 'Roll a DC 15 Perception or Arcana Check');
});

test('cardHeading: a hidden type shows players only the d20, and the DC if shown', () => {
  const side = { picks: ['skill:prc'], ability: 'wis', dc: 15, hideType: true };
  assert.equal(read({ ...side, showDc: true }), 'Roll 1d20 at DC 15');
  assert.equal(read({ ...side, showDc: false }), 'Roll a d20');
  assert.equal(read({ ...side, dc: null }), 'Roll a d20');
  assert.equal(read({ picks: ['save:dex'], dc: 12, showDc: true, hideType: true, lead: 'vs' }), 'vs 1d20 at DC 12');
});

test('cardHeading: the GM sees what players do not, flagged hidden', () => {
  const { parts } = cardHeading({ picks: ['skill:prc'], ability: 'wis', dc: 15, showDc: false, hideType: true, isGM: true });
  assert.deepEqual(parts.map(p => [p.text, p.hidden]), [['DC 15', true], ['Perception (WIS) Check', true]]);
});

test('cardHeading: a hidden type does not apply to several options or dice', () => {
  assert.equal(read({ picks: ['skill:prc', 'skill:arc'], hideType: true }), 'Roll a Perception or Arcana Check');
  assert.equal(read({ picks: ['dice:2d8'], hideType: true }), 'Roll 2d8');
});

test('highestOption: highest modifier, first on a tie, unknown modifiers lose', () => {
  const mods = { 'skill:arc': 3, 'skill:inv': 5, 'skill:his': 5, 'tool:alchemist': null };
  assert.equal(highestOption(['skill:arc', 'skill:inv', 'skill:his'], p => mods[p]), 'skill:inv');
  assert.equal(highestOption(['tool:alchemist', 'skill:arc'], p => mods[p]), 'skill:arc');
  assert.equal(highestOption(['tool:alchemist'], p => mods[p]), 'tool:alchemist');
});
