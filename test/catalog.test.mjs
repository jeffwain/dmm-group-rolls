import { test } from 'node:test';
import assert from 'node:assert/strict';

// catalog.js reads dnd5e's CONFIG and Trait labels; stand in for both.
globalThis.CONFIG = { DND5E: { tools: { alchemist: { ability: 'int' }, thief: { ability: 'dex' } } } };
globalThis.dnd5e = { documents: { Trait: { keyLabel: key => ({ alchemist: "Alchemist's Supplies", thief: "Thieves' Tools" })[key] } } };
const { toolsOf } = await import('../scripts/catalog.js');

test('toolsOf lists tools any selected actor is proficient with', () => {
  const rogue = { system: { tools: { thief: { value: 1 }, alchemist: { value: 0 } } } };
  assert.deepEqual(toolsOf([rogue]).map(t => t.key), ['thief']);
});

test('toolsOf skips a selected actor that has no system data', () => {
  const rogue = { system: { tools: { thief: { value: 1 } } } };
  const vehicle = { type: 'vehicle', name: 'Longship' };
  assert.deepEqual(toolsOf([vehicle, rogue]).map(t => t.key), ['thief']);
});
