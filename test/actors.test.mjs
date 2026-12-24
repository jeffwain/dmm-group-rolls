import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderActors, swapForMembers } from '../scripts/dialog/actors.js';

test('actor rows: checked in the order they were checked, then pinned, then the rest', () => {
  const listed = ['a', 'b', 'c', 'd', 'e'];
  // c was checked before a, so c stays above it even though a is listed first.
  assert.deepEqual(orderActors(listed, { sel: ['c', 'a'], pins: ['e'] }), ['c', 'a', 'e', 'b', 'd']);
  assert.deepEqual(orderActors(listed, { sel: [], pins: [] }), listed);
});

test('swapForMembers: members replace their vehicle or group, and none tick twice', () => {
  assert.deepEqual(swapForMembers(['a', 'ship', 'b'], 'ship', ['b', 'c', 'c']), ['a', 'b', 'c']);
  assert.deepEqual(swapForMembers(['a'], 'ship', ['b']), ['a', 'b']);
});
