# Proposal

## Why

The scheduled room retention workflow has failed on every run since 2026-11-27 (issue #196), on both `azure-develop` and `azure-pro`, with `HTTP 500` when starting a run. Until then runs were green for about 24 hours after the previous deploy.

The most likely cause is the pg-boss token renewal in `workloads.ts`. When the Azure database token nears expiry, a second pg-boss instance is built, `activeBoss` is swapped and the old one is stopped five minutes later. But every job (`RoomRetentionJob` and the others) keeps the boss it was created with, and the new boss gets no queues and no workers (and, on the `properties` path, is never started). After the renewal, `startRun()` runs against a stopped boss and throws, which the controller turns into a 500. The same flaw silently disables the workers of every other job; only retention has a scheduled check that surfaces it.

This diagnosis comes from reading the code and the run history. The backend logs for `Error starting a room retention run` have not been checked yet.

## What Changes

- Give pg-boss a per-connection password function that fetches a fresh Azure token when cloud credentials are enabled, the same approach the Sequelize connection already uses (`beforeConnect`). One pg-boss instance then lives for the whole process and never needs swapping.
- Remove the standby boss swap (`tokenRenewalInterval`, `standbyBoss`, delayed `old.stop()`), so no job can hold a stale instance.
- Make `room-retention-run.sh` print the response body when the backend answers with an unexpected status, so the next failure carries its message.
- Add tests that cover the credential flow and the workflow script's diagnostics.

## Capabilities

### New Capabilities
- `workloads-database-credentials`: the background job system keeps working across database credential expiry, without being re-created.
- `room-retention-workflow`: the scheduled retention workflow reports why the backend refused to start or read a run.

### Modified Capabilities

None.

## Impact

- `code/src/workloads/workloads.ts` (pg-boss construction, renewal removal).
- `code/src/utils.ts` or a small helper for token caching (only if needed).
- `.github/scripts/room-retention-run.sh`.
- Tests under `code/src/workloads/` and for the script.
- No API or dependency changes (`pg` 8.23 and pg-boss 10.4 already accept an async password).
- Non-goal: the failure issue receiving one comment per failed run. That is the intended "open or update" behavior of the alert job and stays as is.
