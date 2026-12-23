/**
 * Text from Foundry's and dnd5e's language files where they have it, else our
 * languages/*.json. Call these when something is shown: nothing is loaded
 * before Foundry's setup.
 */

/** @param {string} key  @param {object} [data]  Values for the text's {placeholders}. */
export function t(key, data) {
  return data ? game.i18n.format(key, data) : game.i18n.localize(key);
}

/** Text that changes with a count, from key.one, key.other or whichever forms the language has. */
export function plural(key, count, data = {}) {
  const form = `${key}.${new Intl.PluralRules(game.i18n.lang).select(count)}`;
  return t(game.i18n.has(form) ? form : `${key}.other`, { count, ...data });
}
