import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canHideType, effectiveDc, isD20Pick, isFinalPick, isRestPick, requestToCard, sideOptions, takesDc, togglePick } from '../scripts/rules/picks.js';

test('togglePick: shift-click adds or removes an option, keeping the last', () => {
  assert.deepEqual(togglePick(['skill:arc'], 'skill:inv'), ['skill:arc', 'skill:inv']);
  assert.deepEqual(togglePick(['skill:arc', 'skill:inv'], 'skill:arc'), ['skill:inv']);
  assert.deepEqual(togglePick(['skill:arc'], 'skill:arc'), ['skill:arc']);
  // Skills, tools, checks and saves mix.
  assert.deepEqual(togglePick(['skill:arc'], 'tool:alchemist'), ['skill:arc', 'tool:alchemist']);
  assert.deepEqual(togglePick(['save:str'], 'save:dex'), ['save:str', 'save:dex']);
});

test('togglePick: dice and other rolls replace the options', () => {
  assert.deepEqual(togglePick(['skill:arc', 'skill:his'], 'dice:1d6'), ['dice:1d6']);
  assert.deepEqual(togglePick(['other:death'], 'skill:arc'), ['skill:arc']);
});

test('sideOptions: a card from before multiple options falls back to its pick', () => {
  assert.deepEqual(sideOptions({ pick: 'skill:prc' }), ['skill:prc']);
  assert.deepEqual(sideOptions({ pick: 'skill:prc', picks: [] }), ['skill:prc']);
  assert.deepEqual(sideOptions({ pick: 'skill:arc', picks: ['skill:arc', 'skill:his'] }), ['skill:arc', 'skill:his']);
});

test('d20 picks, rests and the DC they use', () => {
  assert.equal(isD20Pick('save:dex'), true);
  assert.equal(isD20Pick('dice:1d20'), true);
  assert.equal(isD20Pick('dice:2d6'), false);
  assert.equal(isD20Pick('other:short'), false);
  assert.equal(isRestPick('other:long'), true);
  assert.equal(effectiveDc('other:death', 15), 10);
  assert.equal(effectiveDc('other:init', 15), null);
  assert.equal(effectiveDc('skill:prc', 15), 15);
  assert.equal(effectiveDc('skill:prc', null), null);
});

test('takesDc: every roll but the Other row', () => {
  assert.equal(takesDc(['skill:arc', 'save:dex']), true);
  assert.equal(takesDc(['dice:2d6']), true);
  for (const key of ['death', 'init', 'conc', 'short', 'long']) assert.equal(takesDc([`other:${key}`]), false);
});

test('requestToCard: dnd5e skill, save and Tidy ability requests become one-side cards', () => {
  const targets = [{ actor: 'Actor.a', user: 'u1' }, { actor: 'Actor.b' }];
  assert.deepEqual(requestToCard({ handler: 'skill', data: { skill: 'prc', ability: 'wis' }, targets }), {
    mode: 'roll', rollMode: 'public', dc: null, showDc: false,
    sides: [{ pick: 'skill:prc', ability: 'wis', rows: [{ actor: 'Actor.a' }, { actor: 'Actor.b' }] }],
  });
  const save = requestToCard({ handler: 'save', data: { ability: 'con', target: 15 }, targets });
  assert.equal(save.sides[0].pick, 'save:con');
  assert.equal(save.sides[0].ability, null);
  assert.equal(save.dc, 15);
  assert.equal(requestToCard({ handler: 'tidy5e-sheet.ability', data: { ability: 'str' }, targets }).sides[0].pick, 'check:str');
});

test('requestToCard leaves rests, unknown handlers and empty requests to dnd5e', () => {
  const targets = [{ actor: 'Actor.a' }];
  assert.equal(requestToCard({ handler: 'rest', data: { type: 'short' }, targets }), null);
  assert.equal(requestToCard({ handler: 'other-module.thing', data: {}, targets }), null);
  assert.equal(requestToCard({ handler: 'skill', data: {}, targets }), null);
  assert.equal(requestToCard({ handler: 'save', data: { ability: 'con' }, targets: [] }), null);
});

test('isFinalPick: rests and death saves', () => {
  assert.equal(isFinalPick('other:death'), true);
  assert.equal(isFinalPick('other:long'), true);
  assert.equal(isFinalPick('other:init'), false);
  assert.equal(isFinalPick('save:con'), false);
});

test('canHideType: one d20 roll only', () => {
  assert.equal(canHideType(['skill:prc']), true);
  assert.equal(canHideType(['other:death']), true);
  assert.equal(canHideType(['skill:prc', 'skill:arc']), false);
  assert.equal(canHideType(['dice:1d20']), false);
  assert.equal(canHideType(['other:short']), false);
});
