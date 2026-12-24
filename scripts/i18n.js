/** Uses Foundry's and dnd5e's text when they have it, otherwise our languages/*.json. */
export function t(key, data) {
  return data ? game.i18n.format(key, data) : game.i18n.localize(key);
}

/** Localizes a `.one` / `.other` key for `count`, or whichever forms the language has. */
export function plural(key, count, data = {}) {
  const form = `${key}.${new Intl.PluralRules(game.i18n.lang).select(count)}`;
  return t(game.i18n.has(form) ? form : `${key}.other`, { count, ...data });
}
