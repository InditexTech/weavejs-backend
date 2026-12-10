# Tasks

## 1. Discovery against a restored dump

- [x] 1.1 Restore a dump locally and list the Mastra tables, the pg-boss tables (job, schedule) and every table in `public`, `auth` and `pgboss`; record the names in `design.md` Open Questions and verify no unlisted table remains unexplained
- [x] 1.2 Check the key names (names only, no values) of `.env`, `.env.dev` and `.env.pro` against `DATABASE_*`, `DATABASE_CLOUD_CREDENTIALS` and `AZURE_STORAGE_*`, and verify the wipe can load all three with the room-retention config helpers

## 2. Environment selection and guards

- [x] 2.1 Create `src/actions/wipe-all/environment.ts`: required `--env`, mapping to env files, load of the mapped file, abort on conflicting `ENV_FILE`; verify unit tests cover missing, unknown and conflicting environment
- [x] 2.2 Add target resolution and the banner (env, DB name@host:port, storage account, no secrets); verify a unit test asserts no credential or connection string is printed
- [x] 2.3 Add `targets.ts` (registry of allowed DB host and storage account per environment), account parsing from the connection string and the checks; verify unit tests cover local→remote, dev/pro→local, pro with the dev account, local/dev with the pro account, unregistered host and disagreeing storage settings

## 3. Plan and database wipe

- [x] 3.1 Create `plan.ts` with the app, auth, Mastra, pg-boss and keep lists, reusing `tables.ts`; verify a unit test checks every table named in issue #205 is in scope
- [x] 3.2 Create `database.ts`: count per table, `to_regclass` filtering, unknown-table detection and a single-transaction `TRUNCATE` without `CASCADE`; verify an integration test on a scratch Postgres shows all in-scope tables empty, `SequelizeMeta` untouched, and a forced failure rolls everything back
- [x] 3.3 Add the unknown-table fail-closed behavior and `--allow-unlisted`; verify an integration test with an extra table refuses a real run and reports it in the dry run
- [x] 3.4 Handle absent tables (`weavejs_notice_acceptance`, Mastra, pg-boss); verify an integration test runs successfully when they do not exist

## 4. Blobs and queues

- [x] 4.1 Create `blobs.ts` reusing `createBlobStore` and `buildContainerNames`: count and delete all 12 containers with snapshots and bounded concurrency, skip missing containers, keep containers, skip blobs for `local` unless `--blobs`; verify unit tests with an in-memory `BlobStore` cover the local skip and `--blobs`
- [x] 4.2 Create `queues.ts`: count jobs by state (pg-boss tables are truncated by the database wipe), keep the schema; verify an integration test leaves no pending, scheduled or active jobs
- [x] 4.3 Run an end-to-end check against local Azurite (or the in-memory store) confirming every container is empty and still exists afterwards

## 5. Dry run, execute and verification

- [x] 5.1 Create `action.ts` and the `wipe:all` script in `package.json`: dry run by default, `--execute` for a real run, DB first then blobs then queues, exit codes 0/1/2; verify a unit test asserts nothing is deleted without `--execute`
- [x] 5.2 Create `verify.ts` recounting everything after the wipe, listing counts before and after, exiting non-zero on leftovers; verify a test with a seeded leftover returns status 1 and names it
- [x] 5.3 Use the redacting logger for all output; verify a test shows email-like values are redacted

## 6. Production and activity guards

- [x] 6.1 Create `dryRunRecord.ts`: write `temp/wipe-all/<env>.json` on every dry run (counts, target, timestamp, no PII) and read it back; verify unit tests cover fresh, stale and wrong-target records
- [x] 6.2 Enforce for `pro` a recent matching record, a typed environment-name prompt and a TTY requirement; verify unit tests cover no record, other target, wrong text and non-interactive runs
- [x] 6.3 Add running-application detection (active jobs, recent sessions): refuse in `dev` and `pro` unless `--force`, warn in `local`; verify unit tests per environment

## 7. Documentation and rollout

- [x] 7.1 Write `src/actions/wipe-all/README.md`: usage, flags, guards, required DB and storage roles, backup prerequisite (Postgres point-in-time restore, blob soft-delete or versioning), scale-to-zero step, order local→dev→pro (blobs wiped at dev, shared with local), the `.env.pro` storage account check, ordering before the #204 one-owner migration, post-wipe checks; verify every documented command runs as written against local
- [x] 7.2 Run the full procedure locally against the restored dump and verify the output shows counts before and after, all zero, exit 0
- [ ] 7.3 After the wipe locally, verify the app starts, a new user signs in and must accept the terms again, and a room can be created and deleted
- [x] 7.4 Run lint, the unit tests and `openspec validate wipe-all-data --strict`, and verify they pass
