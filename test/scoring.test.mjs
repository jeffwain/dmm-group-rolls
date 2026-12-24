import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contestResult, groupResult, margin, outcome, rowSuccesses } from '../scripts/rules/scoring.js';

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
