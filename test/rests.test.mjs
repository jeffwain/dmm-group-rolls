import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { i18n } from '../tools/english.mjs';
import { postRestRequest, restNow } from '../scripts/rests.js';

let created;
let handled;
beforeEach(() => {
  created = [];
  handled = [];
  globalThis.game = { i18n, settings: { get: (scope, key) => (`${scope}.${key}` === 'dnd5e.restVariant' ? 'gritty' : null) } };
  globalThis.foundry = { utils: { escapeHTML: s => s.replaceAll('<', '&lt;') } };
  globalThis.CONFIG = { DND5E: {
    restTypes: {
      short: { label: 'Short Rest', icon: 'fork', duration: { normal: 60, gritty: 480 } },
      long: { label: 'Long Rest', icon: 'tent', duration: { normal: 480, gritty: 10080 }, newDay: true, recoverTemp: true, recoverTempMax: true },
    },
    requests: { rest: async (actor, message, data) => {
      if (actor.fails) throw new Error('no rest');
      handled.push([actor.uuid, message.id, data.type]);
    } },
  } };
  globalThis.ChatMessage = { implementation: { create: async data => { created.push(data); return { id: 'm1', ...data }; } } };
});

const actor = uuid => ({ uuid, createRestFlavor: ({ type, duration }) => `${type} ${duration}` });

test("postRestRequest: posts dnd5e's own rest request for the actors", async () => {
  await postRestRequest([actor('Actor.a'), actor('Actor.b')], 'long', 'Under <b>the stars');
  const [message] = created;
  assert.equal(message.type, 'request');
  assert.equal(message.flavor, 'long 10080');
  assert.equal(message.content, '<p>Under &lt;b>the stars</p>');
  assert.deepEqual(message.system, {
    button: { icon: 'tent', label: 'Long Rest' },
    data: { newDay: true, recoverTemp: true, recoverTempMax: true, type: 'long' },
    handler: 'rest',
    targets: [{ actor: 'Actor.a' }, { actor: 'Actor.b' }],
  });
});

test('restNow: rests each actor against the request, past one that fails', async t => {
  t.mock.method(console, 'error', () => {});
  const message = await postRestRequest([actor('Actor.a')], 'short', '');
  await restNow(message, [{ ...actor('Actor.a'), fails: true }, actor('Actor.b')]);
  assert.deepEqual(handled, [['Actor.b', 'm1', 'short']]);
});
