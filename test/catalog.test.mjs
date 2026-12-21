import { test } from 'node:test';
import assert from 'node:assert/strict';

// catalog.js reads dnd5e's CONFIG and Trait labels; stand in for both.
globalThis.CONFIG = { DND5E: {
  tools: { alchemist: { ability: 'int' }, thief: { ability: 'dex' } },
  skills: { prc: { label: 'Perception', ability: 'wis' }, arc: { label: 'Arcana', ability: 'int' } },
  abilities: { wis: { label: 'Wisdom', abbreviation: 'wis' }, dex: { label: 'Dexterity', abbreviation: 'dex' } },
} };
globalThis.dnd5e = { documents: { Trait: { keyLabel: key => ({ alchemist: "Alchemist's Supplies", thief: "Thieves' Tools" })[key] } } };
const { cardHeading, toolsOf } = await import('../scripts/catalog.js');

test('toolsOf lists tools any selected actor is proficient with', () => {
  const rogue = { system: { tools: { thief: { value: 1 }, alchemist: { value: 0 } } } };
  assert.deepEqual(toolsOf([rogue]).map(t => t.key), ['thief']);
});

test('toolsOf skips a selected actor that has no system data', () => {
  const rogue = { system: { tools: { thief: { value: 1 } } } };
  const vehicle = { type: 'vehicle', name: 'Longship' };
  assert.deepEqual(toolsOf([vehicle, rogue]).map(t => t.key), ['thief']);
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
