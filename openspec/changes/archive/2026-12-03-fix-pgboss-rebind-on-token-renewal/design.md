# Design

## Context

`setupWorkloads()` builds one pg-boss and, for `database.kind === "properties"` with cloud credentials, bakes the Azure token into the connection `password` string. A one-minute interval replaces the boss shortly before the token expires. Every job stores its own boss reference at creation, and only `getTask` calls `getWorkloadsInstance()`. See proposal.md - Why.

`pg` 8.23 accepts `password` as an async function, called for each new client, and pg-boss 10.4 forwards its options to `pg.Pool` and types `password` as `string | () => string | () => Promise<string>`. Sequelize already uses the per-connection pattern through `beforeConnect`.

## Goals / Non-Goals

**Goals:**
- A single pg-boss instance for the process lifetime, always able to open connections.
- No job, controller or worker holds a boss that is stopped or unauthenticated.

**Non-Goals:**
- Changing job queue policies, retention logic, or the alert job's comment-per-run behavior.
- Re-architecting how jobs receive their boss (they keep using the constructor-injected instance).

## Decisions

1. **Async `password` function instead of swapping bosses.** It removes the cause (stale references) instead of repairing it, and means no queue re-creation, no `purgeQueue` on live queues, and no double workers. Alternatives: (a) re-initialise every job on the new boss during renewal. This needs `create()` without `purgeQueue` and a registry that rebinds all 15 jobs, which keeps the race window and loses queued jobs. (b) Resolve the boss lazily in each job via `getWorkloadsInstance()`. It fixes enqueueing but not workers, and touches every job.
2. **Cache the token in the provider.** `getDatabaseCloudCredentialsToken()` builds a new credential on each call, so a small wrapper returns the cached token until a few minutes before `expiresOnTimestamp`. Reuse the existing 5 minute threshold. Alternative: no cache, as Sequelize does. Simpler but adds a network call per connection; pool size is small, so this is a low-risk fallback.
3. **Remove `tokenRenewalInterval`, `standbyBoss`, `CLOSE_STANDBY_BOSS_DELAY` and the `initialize=false` branches.** With one boss, `initPgBoss` always starts and initialises. `getWorkloadsInstance()` returns the active boss.
4. **Script diagnostics.** On unexpected statuses in `room-retention-run.sh`, print `jq -r '.message // "no message in the response"'` of `$work_dir/body`, truncated, using `jq` failure-tolerant parsing. The token is only sent as a header through the curl config file, so it never reaches the body output.

## Risks / Trade-offs

- [Existing pooled connections outlive the token] -> Azure only validates the token at connect time; idle connections already survive, and pg-boss recreates failed clients through the password function.
- [Token provider error blocks all pg-boss queries] -> Errors propagate to the caller and are logged; the next connection attempt retries.
- [`connection_string` setups never renewed] -> Unchanged; they keep a static credential.
- [Root cause not yet confirmed from backend logs] -> Verify with the logs of a failing run; if the error differs, revisit before merging.

## Migration Plan

Deploy the backend. No data or config changes. Rollback by redeploying the previous version (retention will work again for about one token lifetime).
