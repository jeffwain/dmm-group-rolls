import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { BORROWED, ENGLISH, i18n } from '../tools/english.mjs';
import { plural } from '../scripts/i18n.js';

const read = dir => readdirSync(new URL(`../${dir}/`, import.meta.url), { recursive: true })
  .filter(name => /\.(js|hbs)$/.test(name))
  .map(name => ({ name: `${dir}/${name}`, text: readFileSync(new URL(`../${dir}/${name}`, import.meta.url), 'utf8') }));
const files = [...read('scripts'), ...read('templates')];
const used = new Set(files.flatMap(f => f.text.match(/DMMGR(\.\w+)+/g) ?? []));

/** A plural key is used by its parent's name. */
const parent = key => key.replace(/\.(zero|one|two|few|many|other)$/, '');

test('every key the code uses is in en.json', () => {
  const missing = [...used].filter(key => !ENGLISH.has(key) && !ENGLISH.has(`${key}.other`));
  assert.deepEqual(missing, []);
});

test('every key in en.json is used', () => {
  const unused = [...ENGLISH.keys()].filter(key => key.startsWith('DMMGR.') && !used.has(key) && !used.has(parent(key)));
  assert.deepEqual(unused, []);
});

test('every Foundry or dnd5e key the code uses is one checked to exist', () => {
  const keys = files.flatMap(f => [...f.text.matchAll(/["']((?:CHAT|COMBAT|COMMON|DICE|DND5E|DOCUMENT|EDITOR|SETTINGS|SIDEBAR|TABLE|TYPES)\.[\w.]+)["']/g)].map(m => m[1]));
  assert.deepEqual([...new Set(keys)].sort(), [...BORROWED.keys()].sort());
});

test('templates hold no text of their own', () => {
  for (const { name, text } of files.filter(f => f.name.endsWith('.hbs'))) {
    const bare = text.replace(/\{\{!--[\s\S]*?--\}\}/g, '').replace(/\{\{[\s\S]*?\}\}/g, '');
    const attributes = [...bare.matchAll(/(?:aria-label|data-tooltip|placeholder|title|alt)="([^"]*)"/g)].map(m => m[1]);
    const words = [...attributes, ...bare.replace(/<[^>]*>/g, '\n').split('\n')].map(s => s.trim())
      // A dice formula reads the same in any language.
      .filter(s => /\p{L}/u.test(s) && !/^\d+d\d+$/.test(s));
    assert.deepEqual(words, [], name);
  }
});

test('plural picks the form for the count', () => {
  globalThis.game = { i18n };
  assert.equal(plural('DMMGR.ACTORS.Count.Selected', 1), '1 actor selected');
  assert.equal(plural('DMMGR.ACTORS.Count.Selected', 0), '0 actors selected');
  // A language with more forms falls back to "other" for one the file lacks.
  globalThis.game = { i18n: { ...i18n, lang: 'pl' } };
  assert.equal(plural('DMMGR.ACTORS.Count.Selected', 3), '3 actors selected');
});
