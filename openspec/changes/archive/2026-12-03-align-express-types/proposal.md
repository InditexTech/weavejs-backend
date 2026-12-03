# Proposal

## Why

`code/package.json` declares `express` `^4.21.2` but `@types/express` `^5.0.0` (lockfile: express 4.22.3, @types/express 5.0.6). The types describe the Express 5 API while the runtime is Express 4, so type-checking can accept code that behaves differently at runtime, or reject valid Express 4 code. Tracked in InditexTech/weavejs-backend#197.

## What Changes

- Change `@types/express` from `^5.0.0` to `^4.17.21` in `code/package.json` so its major matches `express`.
- Regenerate `code/package-lock.json` (this also moves `@types/express-serve-static-core` from 5.x to 4.x).
- Fix any type errors the Express 4 typings reveal in `code/src` (about 30 files import `express`).
- Keep `express` at `^4.21.2`; no runtime change.
- Add a `tsc --noEmit` script so a types/runtime mismatch and type errors are caught outside the Vite build, which does not type-check.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. No externally observable behavior changes; this is dependency/tooling alignment (the change sets `skip_specs: true`).

## Impact

- `code/package.json`, `code/package-lock.json`.
- Possible small type-only edits in `code/src` middlewares, controllers, router and MCP endpoint.
- No API, runtime, or deployment changes.
- Non-goal: migrating `express` to 5 (separate change if wanted). `@modelcontextprotocol/sdk` bundles its own nested `express` 5 and is unaffected.
