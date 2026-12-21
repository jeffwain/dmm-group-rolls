# Build and Release instructions

## Development

```bash
npm run verify    # tests, node --check, templates (if handlebars is installed) and stylelint
```

Tests cover the pure helpers in `scripts/rules.js` and `scripts/catalog.js`, plus the release tools. Foundry-coupled code is verified in-app.

## Releasing

`module.json`'s `version` and URLs are filled in at release during the build.

1. `npm run release` (or draft a release on GitHub with a tag like `v1.2.3` and publish).
2. The Release workflow runs the checks, builds `module.json` and `module.zip` for that version, and attaches them to the release.

To check a build locally: `npm run build -- v1.2.3`, then look in `dist/`.
