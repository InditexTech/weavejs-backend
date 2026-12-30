# Proposal

## Why

The repository has 10 open Dependabot alerts across 7 packages (1 critical, 5 high, 2 medium, 2 low). No reachable exploit path was found in the current code, except `probe-image-size`, whose reachability through `@mastra/memory` is unconfirmed. Fixing them is cheap now and keeps real alerts from getting lost among open ones.

## What Changes

- Remove the direct dependencies `axios` (#321, #322) and `jsdom` (#317, through `parse5`). No import of either was found in the code.
- Upgrade `vite` to at least 8.3.7 (#312).
- Upgrade `better-auth`, `@better-auth/kysely-adapter` and the `@better-auth/core` override together to 1.7.16 (#319).
- Raise the `hono` override to at least 4.13.26 (#320).
- Update `probe-image-size` to at least 7.5.0 in the lockfile (#314, #315, #316).
- Dismiss the `cron-parser` alert (#313) as vulnerable code not used. It comes through `pg-boss` 10, the fixed version is incompatible with it, and the application never creates cron schedules.

Not included: upgrading `pg-boss`, and removing dev dependencies from the runtime Docker image.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. Dependency maintenance only; no spec-level behavior changes (`skip_specs: true`).

## Impact

- `code/package.json` and `code/package-lock.json`.
- Authentication (patch upgrade of `better-auth`) and server canvas rendering (removal of `jsdom`) need verification.
- No API or configuration changes. No database migration expected, to be confirmed during implementation.
- Takes effect in running environments on deploy: `azure-develop` on merge, `azure-pro` by manual run.
