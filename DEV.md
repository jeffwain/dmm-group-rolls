# Build and Release instructions

## Development

```bash
npm run verify    # tests, node --check, templates (if handlebars is installed) and stylelint
```

The tests cover scoring, permissions, wording and translations. Test the dialog and card in Foundry. The release scripts are tested in their own repo.

## Translating

Text comes from Foundry's and dnd5e's own language files where they have the same thing (listed in `tools/english.mjs`); the rest is in `languages/en.json`, one `DMMGR.AREA` block per part of the module. To add a language, copy it to `languages/<code>.json`, translate the values and list it under `languages` in `module.json`.

- Keep the `{placeholders}`; they can go anywhere in the text.
- Texts with `one` and `other` forms change with a count. Add whichever forms the language has (`few`, `many`).
- `ROLL.Lead.RollA` and `ROLL.Lead.RollAn` differ only by English's "a" and "an". Give both the same text if the language has no such split.

The tests fail on a missing or unused key, and on text written straight into a template.

## Releasing

`module.json`'s `version` and URLs are filled in at release during the build.

1. `npm run release` (or draft a release on GitHub with a tag like `v1.2.3` and publish).
2. The Release workflow runs the checks, builds `module.json` and `module.zip` for that version, and attaches them to the release.

To check a build locally: `npm run build -- v1.2.3`, then look in `dist/`.
