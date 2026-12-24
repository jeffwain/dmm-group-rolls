import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepResult } from '../scripts/rolling.js';
import { rowIndex } from '../scripts/socket.js';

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

test('rowIndex follows an actor when rows above it are removed', () => {
  const rows = [{ actor: 'b' }, { actor: 'c' }];
  assert.equal(rowIndex(rows, 1, 'b'), 0);
  assert.equal(rowIndex(rows, 1, 'c'), 1);
  assert.equal(rowIndex(rows, 0, 'a'), -1);
  assert.equal(rowIndex(rows, 1, undefined), 1);
  assert.equal(rowIndex(rows, 5, undefined), -1);
});
