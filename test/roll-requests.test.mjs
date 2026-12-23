import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addToSelection, allowedPatch, article, bestOption, canChangeRoll, canHideType, canSeeResult, contestResult, effectiveDc, groupResult, isD20Pick,
  isFinalPick, isJudged, isRestPick, keepResult, margin, marksFor, orList, orParts, outcome, parsePick, orderActors, requestToCard, rowIndex, rowSuccesses,
  showContestScores, sideOptions, signed, swapForMembers, takesDc, togglePick, whoLabel,
} from '../scripts/rules.js';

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

test('bestOption: highest modifier, first on a tie, unknown modifiers lose', () => {
  const mods = { 'skill:arc': 3, 'skill:inv': 5, 'skill:his': 5, 'tool:alchemist': null };
  assert.equal(bestOption(['skill:arc', 'skill:inv', 'skill:his'], p => mods[p]), 'skill:inv');
  assert.equal(bestOption(['tool:alchemist', 'skill:arc'], p => mods[p]), 'skill:arc');
  assert.equal(bestOption(['tool:alchemist'], p => mods[p]), 'tool:alchemist');
});

test('orList joins option names', () => {
  assert.equal(orList(['Arcana']), 'Arcana');
  assert.equal(orList(['Arcana', 'History']), 'Arcana or History');
  assert.equal(orList(['Arcana', 'Investigation', 'History']), 'Arcana, Investigation or History');
});

test('orParts marks the names apart from the commas and "or"', () => {
  assert.deepEqual(orParts(['Nature', 'Perception', 'Persuasion']), [
    { text: 'Nature', name: true }, { text: ', ', name: false }, { text: 'Perception', name: true },
    { text: ' or ', name: false }, { text: 'Persuasion', name: true },
  ]);
  assert.deepEqual(orParts(['Arcana']), [{ text: 'Arcana', name: true }]);
});

test('parsePick keeps formulas with colons whole', () => {
  assert.deepEqual(parsePick('skill:prc'), { kind: 'skill', key: 'prc' });
  assert.deepEqual(parsePick('dice:2d6'), { kind: 'dice', key: '2d6' });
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

test('outcome: DC, then the GM override wins', () => {
  assert.equal(outcome({ total: 15, dc: 15 }), true);
  assert.equal(outcome({ total: 14, dc: 15 }), false);
  assert.equal(outcome({ total: 14, dc: null }), null);
  assert.equal(outcome({ total: 3, dc: 15, override: 'success' }), true);
  assert.equal(outcome({ total: 30, dc: 15, override: 'fail' }), false);
});

test('margin: a pass is 1, plus 1 per full 5 over the DC', () => {
  assert.equal(margin(10, 11, 5), 0);
  assert.equal(margin(11, 11, 5), 1);
  assert.equal(margin(15, 11, 5), 1);
  assert.equal(margin(16, 11, 5), 2);
  assert.equal(margin(21, 11, 5), 3);
});

test('rowSuccesses: what one row adds to a group roll', () => {
  const points = { score: 'points', step: 5 };
  assert.equal(rowSuccesses({ total: 28, dc: 10 }, points), 4);
  assert.equal(rowSuccesses({ total: 12, dc: 10 }, points), 1);
  assert.equal(rowSuccesses({ total: 28, dc: 10 }, { score: 'count', step: 5 }), 1);
  assert.equal(rowSuccesses({ total: 8, dc: 10 }, points), 0);
  // A pass marked by hand short of the DC counts once.
  assert.equal(rowSuccesses({ total: 8, dc: 10, override: 'success' }, points), 1);
});

test('groupResult counts successes, or points, and waits for rolls', () => {
  const rows = [{ total: 18, dc: 12 }, { total: 9, dc: 12 }, { total: 22, dc: 12 }];
  assert.deepEqual(groupResult(rows, { need: 2, score: 'count', step: 5 }), { value: 2, need: 2, passed: true, pending: false });
  // 18 vs 12 = 2, 9 fails = 0, 22 vs 12 = 3.
  assert.deepEqual(groupResult(rows, { need: 5, score: 'points', step: 5 }), { value: 5, need: 5, passed: true, pending: false });
  assert.equal(groupResult([{ total: 8, dc: 12, override: 'success' }], { need: 1, score: 'points', step: 5 }).value, 1);
  assert.equal(groupResult([...rows, { total: null, dc: 12 }], { need: 3, score: 'count', step: 5 }).passed, null);
  assert.equal(groupResult(rows, { need: 3, score: 'count', step: 5 }).passed, false);
});

test('contestResult sums each side and names the winner', () => {
  assert.deepEqual(contestResult([[{ total: 14 }], [{ total: 11 }]]), { values: [14, 11], winner: 0, pending: false });
  assert.equal(contestResult([[{ total: 9 }, { total: 9 }], [{ total: 18 }]]).winner, 'tie');
  assert.equal(contestResult([[{ total: 9 }], [{ total: null }]]).winner, null);
});

test('who sees results', () => {
  assert.equal(canSeeResult('public', { isGM: false, isOwner: false }), true);
  assert.equal(canSeeResult('gm', { isGM: false, isOwner: true }), true);
  assert.equal(canSeeResult('gm', { isGM: false, isOwner: false }), false);
  assert.equal(canSeeResult('blind', { isGM: false, isOwner: true }), false);
  assert.equal(canSeeResult('blind', { isGM: true, isOwner: false }), true);
});

test('labels', () => {
  assert.equal(signed(3), '+3');
  assert.equal(signed(-1), '\u22121');
  assert.equal(signed(null), '');
  assert.equal(article('Initiative'), 'an');
  assert.equal(article('Deception'), 'a');
  assert.equal(whoLabel(['Milton Murderhoof', 'Eset Bodil']), 'Milton & Eset');
  assert.equal(whoLabel(['A x', 'B y', 'C z', 'D w']), 'A, B +2');
});

test('actor rows: checked in the order they were checked, then pinned, then the rest', () => {
  const listed = ['a', 'b', 'c', 'd', 'e'];
  // c was checked before a, so c stays above it even though a is listed first.
  assert.deepEqual(orderActors(listed, { sel: ['c', 'a'], pins: ['e'] }), ['c', 'a', 'e', 'b', 'd']);
  assert.deepEqual(orderActors(listed, { sel: [], pins: [] }), listed);
});

test('adding members appends the unchecked ones after the current selection', () => {
  assert.deepEqual(addToSelection(['a', 'b'], ['c', 'a', 'd', 'c']), ['a', 'b', 'c', 'd']);
  assert.deepEqual(addToSelection([], []), []);
});

test('takesDc: every roll but the Other row', () => {
  assert.equal(takesDc(['skill:arc', 'save:dex']), true);
  assert.equal(takesDc(['dice:2d6']), true);
  for (const key of ['death', 'init', 'conc', 'short', 'long']) assert.equal(takesDc([`other:${key}`]), false);
});

test('swapForMembers: members replace their vehicle or group, and none tick twice', () => {
  assert.deepEqual(swapForMembers(['a', 'ship', 'b'], 'ship', ['b', 'c', 'c']), ['a', 'b', 'c']);
  assert.deepEqual(swapForMembers(['a'], 'ship', ['b']), ['a', 'b']);
});

test('contestResult with a DC: totals score their margin over it', () => {
  // 19 and 16 beat DC 15 by 4 and 1; 18 beats it by 3.
  const a = [{ total: 19, dc: 15 }, { total: 16, dc: 15 }];
  const b = [{ total: 18, dc: 15 }, { total: 9, dc: 15 }];
  assert.deepEqual(contestResult([a, b], 'total'), { values: [5, 3], winner: 0, pending: false });
});

test('contestResult with a DC: successes count rolls that reach it', () => {
  const a = [{ total: 15, dc: 15 }, { total: 9, dc: 15 }];
  const b = [{ total: 16, dc: 15 }, { total: 20, dc: 15 }];
  assert.deepEqual(contestResult([a, b], 'successes'), { values: [1, 2], winner: 1, pending: false });
});

test('contestResult with a DC: nobody wins when neither side beats it', () => {
  const low = [[{ total: 8, dc: 15 }], [{ total: 12, dc: 15 }]];
  assert.equal(contestResult(low, 'total').winner, 'none');
  assert.equal(contestResult(low, 'successes').winner, 'none');
  // Without a DC, equal scores are still a tie.
  assert.equal(contestResult([[{ total: 12 }], [{ total: 12 }]]).winner, 'tie');
});

test('marksFor: the GM gets both marks, players only the one that applies', () => {
  assert.deepEqual(marksFor({ isGM: true, judged: true, ok: null }), ['success', 'fail']);
  assert.deepEqual(marksFor({ isGM: true, judged: true, ok: false }), ['success', 'fail']);
  assert.deepEqual(marksFor({ isGM: false, judged: true, ok: true }), ['success']);
  assert.deepEqual(marksFor({ isGM: false, judged: true, ok: false }), ['fail']);
  // No DC and no override: nothing to judge, so no mark.
  assert.deepEqual(marksFor({ isGM: false, judged: true, ok: null }), []);
  assert.deepEqual(marksFor({ isGM: true, judged: false, ok: true }), []);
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

test('isJudged: players see how a row went once every entrant has rolled', () => {
  const row = { isGM: false, visible: true, rolled: true, rest: false, showDc: false, override: '', dc: 15 };
  assert.equal(isJudged({ ...row, allRolled: false }), false);
  assert.equal(isJudged({ ...row, allRolled: true }), true);
  // Before then: a shown DC, a GM mark, or a death save's known 10 still judge it.
  assert.equal(isJudged({ ...row, allRolled: false, showDc: true }), true);
  assert.equal(isJudged({ ...row, allRolled: false, override: 'fail' }), true);
  assert.equal(isJudged({ ...row, allRolled: false, knownDc: true }), true);
  // A hidden DC that happens to be 10 is still hidden.
  assert.equal(isJudged({ ...row, allRolled: false, dc: 10 }), false);
  // Never for a hidden result, an unrolled row or a rest.
  assert.equal(isJudged({ ...row, allRolled: true, visible: false }), false);
  assert.equal(isJudged({ ...row, allRolled: true, rolled: false }), false);
  assert.equal(isJudged({ ...row, allRolled: true, rest: true }), false);
  assert.equal(isJudged({ ...row, isGM: true, allRolled: false }), true);
});

test('canChangeRoll: the GM always; players only for their own actors, and only when allowed', () => {
  const row = { isGM: false, isOwner: true, rolled: true, final: false, allowReroll: true };
  assert.equal(canChangeRoll(row), true);
  assert.equal(canChangeRoll({ ...row, allowReroll: false }), false);
  assert.equal(canChangeRoll({ ...row, isOwner: false }), false);
  assert.equal(canChangeRoll({ ...row, isGM: true, allowReroll: false }), true);
  assert.equal(canChangeRoll({ ...row, rolled: false }), false);
  assert.equal(canChangeRoll({ ...row, final: true }), false);
  // Not even the GM: a death save is already on the actor.
  assert.equal(canChangeRoll({ ...row, isGM: true, final: true }), false);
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

test('groupResult and contestResult wait for the GM when there is no DC', () => {
  const count = { need: 1, score: 'count', step: 5 };
  assert.equal(groupResult([{ total: 20, dc: null }, { total: 3, dc: null }], count).passed, null);
  const marked = [{ total: 20, dc: null, override: 'fail' }, { total: 3, dc: null, override: 'fail' }];
  assert.equal(groupResult(marked, count).passed, false);
  assert.equal(groupResult([], count).passed, null);
  assert.equal(contestResult([[{ total: 20, dc: null }], [{ total: 3, dc: null }]], 'successes').winner, null);
  const judged = [[{ total: 20, dc: null, override: 'success' }], [{ total: 3, dc: null, override: 'fail' }]];
  assert.equal(contestResult(judged, 'successes').winner, 0);
});

test('showContestScores: a hidden DC keeps players from the scores that would reveal it', () => {
  const view = { isGM: false, hiddenDc: true, compare: 'total', pending: false };
  assert.equal(showContestScores(view), false);
  assert.equal(showContestScores({ ...view, isGM: true }), true);
  assert.equal(showContestScores({ ...view, hiddenDc: false }), true);
  // Who passed shows on each row once everyone has rolled, so the count may too.
  assert.equal(showContestScores({ ...view, compare: 'successes' }), true);
  assert.equal(showContestScores({ ...view, compare: 'successes', pending: true }), false);
});

test('allowedPatch: players may roll once, and change it only when rerolls are allowed', () => {
  const side = { pick: 'skill:prc', picks: ['skill:prc', 'skill:arc'] };
  const open = { roll: null, done: false };
  const rolled = { roll: { total: 9 }, done: true };
  const patch = { roll: { total: 20 }, done: true };
  const player = { isGM: false, isOwner: true, allowReroll: false };
  const gm = { isGM: true, isOwner: false, allowReroll: false };
  assert.deepEqual(allowedPatch(side, open, { patch, first: true }, player), patch);
  assert.equal(allowedPatch(side, open, { patch, first: true }, { ...player, isOwner: false }), null);
  assert.equal(allowedPatch(side, rolled, { patch }, player), null);
  assert.deepEqual(allowedPatch(side, rolled, { patch }, { ...player, allowReroll: true }), patch);
  assert.deepEqual(allowedPatch(side, rolled, { patch }, gm), patch);
  // A first roll never replaces a result, not even the GM's.
  assert.equal(allowedPatch(side, rolled, { patch, first: true }, gm), null);
  // Marks are the GM's; an option has to be one that was offered.
  assert.equal(allowedPatch(side, open, { patch: { override: 'success' } }, player), null);
  assert.deepEqual(allowedPatch(side, open, { patch: { done: true, pick: 'skill:ste' } }, player), { done: true });
  assert.equal(allowedPatch({ pick: 'other:death' }, rolled, { patch }, { ...player, allowReroll: true }), null);
});

test('rowIndex follows an actor when rows above it are removed', () => {
  const rows = [{ actor: 'b' }, { actor: 'c' }];
  assert.equal(rowIndex(rows, 1, 'b'), 0);
  assert.equal(rowIndex(rows, 1, 'c'), 1);
  assert.equal(rowIndex(rows, 0, 'a'), -1);
  assert.equal(rowIndex(rows, 1, undefined), 1);
  assert.equal(rowIndex(rows, 5, undefined), -1);
});

test('keepResult: one die kept, a minimum counted, a rerolled die left out', () => {
  const active = results => results.filter(r => r.active).map(r => r.count ?? r.result);
  // Reliable Talent: Foundry flags a raised die as rerolled, but it's still in play.
  const raised = [{ result: 3, count: 10, rerolled: true, active: true }, { result: 14, active: true }];
  keepResult(raised, 'adv');
  assert.deepEqual(active(raised), [14]);
  keepResult(raised, 'dis');
  assert.deepEqual(active(raised), [10]);
  keepResult(raised, 'normal');
  assert.deepEqual(active(raised), [10]);
  // Halfling Luck: the 1 was rerolled away.
  const lucky = [{ result: 1, rerolled: true, active: false }, { result: 8, active: true }, { result: 12, active: true }];
  keepResult(lucky, 'dis');
  assert.deepEqual(active(lucky), [8]);
});
