# Design

## Context

See proposal.md - Why. Constraints that shape the approach:

- `better-auth`, `@better-auth/kysely-adapter` and the `@better-auth/core` override are pinned to the same exact version.
- `jsdom` 26 requires `parse5` ^7, while the `parse5` fix is in 8.x.
- `pg-boss` 10 requires `cron-parser` ^4.9.0 and calls `parseExpression()`, which 5.x replaced.
- `@mastra/memory` requires `probe-image-size` ^7.2.3, which already allows the fixed version.
- `postinstall` copies assets and applies patches, so installs must run it successfully.

## Goals / Non-Goals

**Goals:**

- Close 9 alerts with the smallest dependency change and record why the tenth is dismissed.

**Non-Goals:**

- Upgrading other outdated packages, including newer `better-auth` patches.
- Upgrading `pg-boss` or patching it.
- Pruning dev dependencies from the runtime image.

## Decisions

- **Remove `axios` and `jsdom` instead of upgrading them.** No import was found in `src`, `scripts`, the Weave.js packages or Konva. Removal closes three alerts and shrinks the install. Alternatives: upgrade `axios`; for `parse5`, move to a much newer `jsdom` or force `parse5` 8 (ESM only) under `jsdom` 26.
- **`better-auth` 1.7.16, not the latest.** It is the first fixed version, which keeps the change in authentication behavior small.
- **Raise floors where `package.json` states a range or override** (`vite`, `hono`), so a regenerated lockfile cannot go back to a vulnerable version. `probe-image-size` is transitive and its parent range already allows the fix, so a lockfile update is enough; no new override.
- **Lock `vite` 8.4.6, with the floor at `^8.3.7`.** Locking 8.3.7 pulls `rolldown` 1.2.19, whose wasm binding made npm write a lockfile with missing `@emnapi` entries. `rolldown` 1.6.0, used by 8.4.6, does not. Alternative: edit the lockfile by hand.
- **Dismiss `cron-parser` as `not_used`.** `pg-boss` only parses expressions for rows in its schedule table, and the application never calls `schedule()`. Alternatives: override 5.x and `patch-package` `pg-boss` (a patch to own), or upgrade `pg-boss` to 12 (major version with a database schema migration).

## Risks / Trade-offs

- [`jsdom` or `axios` is needed at runtime in a way a search does not show] → Run build, tests and `check:text` on a clean install, and smoke test export on `azure-develop`.
- [`better-auth` upgrade changes the database schema or sign-in behavior] → Compare the schema definitions before merge, run the auth tests, and smoke test social sign-in on `azure-develop`. If the schema changes, stop and revise this design.
- [Lockfile picks up the internal npm registry and breaks CI] → Pass `--registry=https://registry.npmjs.org/` and check `grep -c jfrog` returns 0.
- [User-defined cron schedules added later would make the dismissed alert relevant] → The dismissal comment says to revisit it then.

## Migration Plan

1. Merge to `main`; `azure-develop` deploys automatically and Dependabot closes the fixed alerts.
2. Smoke test on `azure-develop`: social sign-in, a page or PDF export, and an AI chat with an image.
3. Deploy `azure-pro` with the `Code deploy` workflow in a normal release. It ships everything on `main`.

Rollback: revert the merge commit and redeploy. No data migration is expected.
