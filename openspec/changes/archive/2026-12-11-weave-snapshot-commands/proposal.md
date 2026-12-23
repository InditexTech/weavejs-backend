# Proposal

## Why

Testing an unreleased `@inditextech/*` build here means hand-uncommenting the Verdaccio lines in `code/.npmrc`, editing six exact `5.9.0` pins in `code/package.json`, installing, and undoing it all later. The undo is easy to forget, and the `.npmrc` switch redirects every package, not only `@inditextech/*`. The Weave.js side is getting a safe `publish:verdaccio` command (InditexTech/weavejs#1334); this repo needs the matching consumer side (issue #213).

## What Changes

- Add `npm run weave:snapshot -- <version>` in `code/`:
  - refuses to run if `code/package.json` or `code/package-lock.json` has uncommitted changes;
  - sets every `@inditextech/*` dependency to `<version>` (derived by scope prefix, not hardcoded);
  - installs with a registry configuration that maps only the `@inditextech` scope to `http://localhost:4873/`, supplied through env/CLI and a temporary userconfig, never by editing `.npmrc`;
  - checks that `npm ls` reports a single resolved version of `@inditextech/weave-sdk` (and of every other `@inditextech/*` package).
- Add `npm run weave:snapshot:reset`: restores `package.json` and `package-lock.json` from git and reinstalls from the normal registry.
- Document both commands in `CONTRIBUTING.md`.
- No change to `.npmrc`, the pinned versions on `main`, or the `overrides` block.

## Capabilities

### New Capabilities

None. This is developer tooling and documentation; no runtime or spec-level behavior changes.

### Modified Capabilities

None. The change sets `skip_specs: true`.

## Impact

- New: `code/scripts/weave-snapshot.mjs` (plus helpers), two `scripts` entries in `code/package.json`.
- Docs: `CONTRIBUTING.md`.
- Dependencies: none added.
- Out of scope: upgrading the `5.9.0` pins to current release; the publishing side (weavejs#1334).
