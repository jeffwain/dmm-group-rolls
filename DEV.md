# Build and Release instructions

## Development

```bash
npm run verify    # tests, node --check, templates (if handlebars is installed) and stylelint
```

Tests cover the pure helpers in `scripts/rules.js` and `scripts/catalog.js`, plus the release tools. Foundry-coupled code is verified in-app.

Locally, `E:\Foundry v14\Data\modules\dmm-group-rolls` is a junction to this folder, so a reload picks up changes.

## Releasing

`module.json`'s `version` and URLs are filled in at release during the build. The release tools come from `foundry-vtt-module-release`.

1. `npm run release` (or draft a release on GitHub with a tag like `v1.2.3` and publish).
2. The Release workflow runs the checks, builds `module.json` and `module.zip` for that version, and attaches them to the release.

To check a build locally: `npm run build -- v1.2.3`, then look in `dist/`.
