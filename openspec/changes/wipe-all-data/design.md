# Design

## Context

Requirements are in `specs/data-wipe/spec.md`, motivation in `proposal.md`.

Existing pieces to reuse (all under `code/`):

- `src/actions/room-retention/` already has `createBlobStore` (connection string or `DefaultAzureCredential`), `buildContainerNames`/`buildContainerSpecs` (the 12 containers), `tables.ts` (FK-safe delete order), `buildPoolConfig` (`DATABASE_*` variables) and a redacting logger.
- `src/actions/pii-backfill/action.ts` is the precedent for a one-off `tsx` script with `--dry-run`.
- `config/config.cjs` and the `db:migrate:*` scripts select the environment through `ENV_FILE` (`.env`, `.env.dev`, `.env.pro`). `NODE_ENV=production` is used for both dev and pro, so it cannot identify the environment.
- pg-boss runs in the default `pgboss` schema with `migrate: true` (`src/workloads/workloads.ts`). Mastra tables are created by `PostgresStore` (`src/database/mastra.init.ts`); their names are not verified yet.
- FKs: `auth.session` and `auth.account` cascade from `auth.user`. `weavejs_image`/`weavejs_video` reference `weavejs_task` without cascade. Page, room_user and room_access cascade from `weavejs_room`.
- `.env*` (except `.env.example`) and `temp/` are gitignored.

## Goals / Non-Goals

**Goals:**
- One tool, same code path for local, dev and pro, with guards that depend on the environment.
- Hard to point at the wrong target; cheap to dry-run; verifiable result.

**Non-Goals:**
- Backups or restore. They are a manual prerequisite.
- Selective or partial wipes, or wiping per user or per room (that is room retention and #204).
- Changing schema, migrations or application behavior.
- Stopping or scaling the application. The tool only detects it.

## Decisions

### D1: Script under `src/actions/wipe-all/`, exposed as `npm run wipe:all`
Follows `retention:run` and `pii:backfill`. Modules: `action.ts` (flags, banner, orchestration), `environment.ts` (env mapping and guards), `plan.ts` (tables, containers), `database.ts`, `blobs.ts`, `queues.ts`, `verify.ts`, `dryRunRecord.ts`, plus a README. Logic is split from I/O (injected DB and blob store) so it can be unit tested like `sweep.ts`.
*Alternative:* a runbook with SQL and az CLI. Rejected: no dry-run counts, no guard, not repeatable.

### D2: `--env local|dev|pro` is required and maps to an env file
`local` → `.env`, `dev` → `.env.dev`, `pro` → `.env.pro`. The script loads the file itself (dotenv) and ignores shell values for the variables it uses. It aborts if `ENV_FILE` is set and resolves to a different file. `NODE_ENV` is not used.
*Alternative:* reuse only `ENV_FILE`. Rejected: nothing in the command says which environment it is, and shell leakage is easy.

### D3: Dry run is the default, `--execute` enables deletion
Matches the non-destructive default of `RETENTION_DRY_RUN`. A dry-run flag can be forgotten, an execute flag cannot be forgotten in the dangerous direction. No database-name confirmation: the environment is already explicit and the name would just be echoed back.

### D4: Per-environment target allow-list
The env files are switched by hand (lines commented in and out), and today `.env`, `.env.dev` and `.env.pro` all have the dev storage account (`weavejsdevelop`) active; pro's account (`weavejspro`) is only present as commented lines. The script therefore does not trust the file and holds a committed registry (no secrets) in `targets.ts`:

| env | DB host | storage account |
|---|---|---|
| local | local host (`localhost`, `127.0.0.1`, `::1`) | `weavejsdevelop` |
| dev | `psql-weavejs-develop.postgres.database.azure.com` | `weavejsdevelop` |
| pro | `psql-weavejs-pro.postgres.database.azure.com` | `weavejspro` |

The account is parsed from `AccountName` in `AZURE_STORAGE_CONNECTION_STRING` (or `AZURE_STORAGE_ACCOUNT_NAME`); if both exist they must agree. Any mismatch aborts, which also covers dev and pro resolving to the same target. The key is never printed.
*Alternative:* trust the env file and check only dev≠pro. Rejected: a pro file with the dev account active would pass and wipe the dev storage.

### D5: Production gate with a recorded dry run
Every dry run writes `temp/wipe-all/<env>.json` with env, DB host/name, storage account, per-table and per-container counts and a timestamp (no PII). A real run for `pro` requires a record for the same target younger than 60 minutes (constant, adjustable by flag) and a typed prompt (`pro`) on an interactive TTY. Local and dev only need `--execute`.
*Alternative:* typed prompt only. Rejected: it does not guarantee the counts were reviewed. *Alternative:* enforce dev-before-pro through recorded state. Rejected as over-engineered; the README checklist covers the order.

### D6: Database wipe
- Table list: explicit lists (from `tables.ts` plus the others) filtered by `to_regclass`, so absent tables are skipped.
- One transaction: a single `TRUNCATE` of all in-scope tables, without `CASCADE`, which is faster than `DELETE` and atomic. A table outside the list that references one inside makes the statement fail and roll back instead of being emptied silently. `lock_timeout` is set so it fails fast if the app still holds locks. Rows counted before and after with `count(*)`.
- Mastra tables: discovered by name prefix `mastra_` in `public`. Their schema is kept.
- Queue: `TRUNCATE pgboss.job, pgboss.archive, pgboss.schedule`. Keep `pgboss.queue`, `subscription` and `version`. If pg-boss has not run its migrations in an environment the tables are absent and skipped.
- Safety net: enumerate ordinary tables (not partitions) in `public`, `auth`, `pgboss` and flag any not in scope or on the keep list (`SequelizeMeta`, pg-boss version/bookkeeping tables). Real runs refuse while one exists, unless `--allow-unlisted`. 
*Alternative:* ordered `DELETE`, as in the issue text. Rejected: slower, row locks, and no benefit once the safety net lists every table.

### D7: Blob wipe
Local and dev share the storage account, so a blob wipe from `local` deletes dev's blobs while dev's database still references them. For `local` the blob step is therefore skipped by default (banner says so, verification covers database and queue only) and runs only with `--blobs`. Blobs are wiped at the `dev` step. Reuse `createBlobStore` and the 12 container names; delete each blob with snapshots (`deleteIfExists({ deleteSnapshots: "include" })`) with bounded concurrency; skip missing containers; never delete containers. Database first, blobs second, so a partial failure leaves harmless orphan blobs, never rows pointing at missing blobs. Re-running is idempotent.
*Alternative:* delete and recreate containers. Rejected: loses container configuration and RBAC.

### D8: Running-application detection
Before a real run: count `pgboss.job` in `active` state and `auth.session` rows with recent `updatedAt`. Found in `dev`/`pro` → refuse unless `--force`; in `local` → warn. The README states the app must be scaled to zero first.

### D9: Verification and output
After the wipe, recount everything; any non-zero count exits with status 1 and names it. Output uses the redacting logger and prints only counts and table/container names. Exit codes: 0 ok, 1 verification failed or guard refused, 2 usage error.

## Risks / Trade-offs

- [No known backup mechanism] → README prerequisite: confirm Azure Postgres point-in-time restore and blob soft-delete/versioning before pro. The tool cannot check it.
- [Wipe in the wrong environment] → required `--env`, target banner, per-environment allow-list of DB host and storage account, pro dry-run record and typed prompt.
- [Local blob wipe destroys dev blobs] → blobs skipped for `local` unless `--blobs`.
- [App repopulates data during the wipe] → activity detection, README says to scale the app down first; verification catches leftovers.
- [`TRUNCATE` reaches an unlisted table] → no `CASCADE`, so a referencing table outside the list fails the statement and rolls back; the unknown-table check also refuses first.
- [Mastra and pg-boss table names unverified] → name resolution against a restored dump is the first task; absent tables are skipped, unlisted ones are flagged.
- [Insufficient privileges in dev/pro (`TRUNCATE`, blob delete)] → dry run also checks `has_table_privilege` and a blob delete permission probe is not possible without deleting, so the README lists the required roles.
- [Cloud-credential DB passwords expire] → `DATABASE_CLOUD_CREDENTIALS` is supported through the same token provider used by `pii-backfill`; the script is short-lived so one token suffices.
- [Terms must be re-accepted by everyone] → intended (decision in #205).

## Migration Plan

Per environment, in order local, dev, pro:
1. Test locally against a restored dump (also resolves the open table names). Blobs are skipped for `local` (shared with dev).
2. Back up Postgres and blob storage; keep the backup for a short window.
3. Scale the application to zero.
4. Fix `.env.pro` first if it still has the dev storage account active; the script refuses otherwise. `npm run wipe:all -- --env <env>` (dry run); review and attach counts to the issue.
5. `npm run wipe:all -- --env <env> --execute` (pro: typed prompt).
6. Confirm the script exits 0 with all counts zero.
7. Run pending migrations (`db:migrate:*`), including the one-owner migration from #204.
8. Start the app; check sign-in, terms acceptance, create and delete a room.

Rollback: restore from the backup taken in step 2. After the backup window in production the wipe is irreversible.

## Open Questions

None. Resolved against a scratch Postgres with all migrations applied, `mastra.init.ts` run and pg-boss started:

- Mastra tables: about 34 `public.mastra_*` tables (messages, threads, resources, agents, scorers, workflow snapshots, and so on), matched by the `mastra_` prefix instead of a fixed list, because the set depends on the Mastra version. Some hold configuration (agents, skills, prompt blocks); they are in scope because the decision was to wipe the Mastra tables.
- pg-boss (partitioned layout): `pgboss.job` is partitioned and each queue has its own `pgboss.j<hash>` partition, so truncating the parent clears them. The wipe truncates `job`, `archive` and `schedule`. `queue`, `subscription` and `version` are kept (queue definitions and migration state).
- Unlisted tables seen: none besides the above; `public.SequelizeMeta` is the only kept table in `public`.
