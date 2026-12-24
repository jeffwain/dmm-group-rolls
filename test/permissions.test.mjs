import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowedPatch, canChangeRoll, canSeeResult, isJudged, marksFor, showContestScores } from '../scripts/rules/permissions.js';

test('who sees results', () => {
  assert.equal(canSeeResult('public', { isGM: false, isOwner: false }), true);
  assert.equal(canSeeResult('gm', { isGM: false, isOwner: true }), true);
  assert.equal(canSeeResult('gm', { isGM: false, isOwner: false }), false);
  assert.equal(canSeeResult('blind', { isGM: false, isOwner: true }), false);
  assert.equal(canSeeResult('blind', { isGM: true, isOwner: false }), true);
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
