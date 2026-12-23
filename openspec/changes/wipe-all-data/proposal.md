# Proposal

## Why

The dev and production databases and blob storage must be cleaned completely, once, now (issue #205). The wipe is independent of the account-deletion work (#204) and must run before the migration that enforces one owner per room, so that migration's duplicate-owner pre-check finds nothing. Users are not notified: they lose their accounts and everything in them. Doing this by hand across 14 app tables, the `auth` schema, Mastra tables, the pg-boss queue and 12 blob containers is error-prone, and the result has to be verifiable.

## What Changes

- Add a reusable, environment-aware wipe script (`npm run wipe:all`) that removes all data and keeps the schema, migration history (`SequelizeMeta`), configuration and PII encryption keys.
- The script selects the environment with a required `--env local|dev|pro`, loads the matching env file (`.env`, `.env.dev`, `.env.pro`), and refuses on any mismatch between the selected environment and the resolved targets.
- Dry run is the default: it prints row counts per table and blob counts per container and changes nothing. A real run needs `--execute`. Production also needs a recent dry run for the same target and an interactive typed confirmation.
- The wipe covers:
  - the 14 `weavejs_*` app tables (and `weavejs_notice_acceptance` when it exists),
  - `auth.user`, `session`, `account`, `verification`,
  - the Mastra tables,
  - pending and scheduled pg-boss jobs,
  - every blob in all 12 containers used by the application (not only rooms, images and videos).
- After the wipe the script verifies that every count is zero and exits non-zero otherwise.
- Document the operational procedure (backup, stop the app, order local, dev, pro, post-wipe checks, run pending migrations) in a README next to the script.

No application behavior changes. No schema or migration changes.

## Capabilities

### New Capabilities
- `data-wipe`: the one-off full-wipe tool, its environment selection and guards, dry-run and verification behavior, and the scope of data it removes and keeps.

### Modified Capabilities
<!-- None. Existing requirements (room-retention, account-deletion, legal-acceptance) are unchanged. -->

## Impact

- New code under `code/src/actions/wipe-all/` and a `wipe:all` entry in `code/package.json`. It reuses `createBlobStore`, `buildContainerNames`/`buildContainerSpecs` and `tables.ts` from `src/actions/room-retention/`.
- Runs against Postgres (`public`, `auth`, `pgboss`, Mastra tables) and Azure Blob Storage with the credentials of the selected environment's env file.
- Operationally destructive and irreversible in production once the backup window ends. Backups are not part of the tool and no backup mechanism is known to exist, so confirming point-in-time restore and blob soft-delete or versioning is a prerequisite.
- Must run before the one-owner-per-room migration from #204. Users must accept the legal terms again after the wipe.
