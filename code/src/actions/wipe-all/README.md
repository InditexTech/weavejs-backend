<!--
SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)

SPDX-License-Identifier: Apache-2.0
-->

# Wipe all data

One-off tool that removes **all** data of an environment (issue #205). Users
lose their accounts and everything in them, and they are not notified. It is
irreversible once the backup is gone.

It removes:

- the application tables (`weavejs_room`, `weavejs_page`, `weavejs_task`,
  `weavejs_image`, `weavejs_video`, `weavejs_template`, `weavejs_thread`,
  `weavejs_thread_answer`, `weavejs_connection`, `weavejs_ai_chat`,
  `weavejs_ai_chat_message`, `weavejs_room_user`, `weavejs_room_access`,
  `weavejs_legal_acceptance`, and `weavejs_notice_acceptance` if it exists),
- the auth tables (`auth.user`, `session`, `account`, `verification`),
- the Mastra tables (every `public.mastra_*` table),
- the pg-boss jobs (`pgboss.job`, `archive`, `schedule`),
- every blob in the 12 containers the application uses (rooms, images,
  videos, generated-images, exported-images, exported-pdf, pages-thumbnails,
  rooms-thumbnails, templates-images, standalone-images,
  standalone-instance-image-data, presentation-images).

It keeps the schema, `SequelizeMeta`, `pgboss.queue`, `pgboss.subscription`,
`pgboss.version`, the blob containers, the configuration and the PII keys.

## Usage

```sh
npm run wipe:all -- --env local            # dry run: counts only
npm run wipe:all -- --env dev              # dry run
npm run wipe:all -- --env pro              # dry run

npm run wipe:all -- --env local --execute  # deletes
npm run wipe:all -- --env dev   --execute
npm run wipe:all -- --env pro   --execute  # asks you to type "pro"
```

| Flag | Meaning |
|---|---|
| `--env local\|dev\|pro` | Required. Selects `.env`, `.env.dev` or `.env.pro`. |
| `--execute` | Deletes. Without it nothing is changed. |
| `--blobs` | Also wipes blobs for `local` (skipped by default, see below). |
| `--force` | Continues in dev or pro although the application seems to be running. |
| `--allow-unlisted` | Continues although there are tables the tool does not know. |

Exit codes: `0` done and verified, `1` refused or something was left behind,
`2` wrong arguments.

The script reads only the env file of the selected environment. Values
exported in your shell are ignored, and it stops if `ENV_FILE` points to another
file. Credentials are never printed.

## Guards

- **Target registry.** `src/actions/wipe-all/targets.ts` lists, per environment,
  the database host and the storage account it may touch. Anything else stops
  the run, whatever the env file says:

  | env | database host | storage account |
  |---|---|---|
  | local | `localhost`, `127.0.0.1`, `::1` | `weavejsdevelop` |
  | dev | `psql-weavejs-develop.postgres.database.azure.com` | `weavejsdevelop` |
  | pro | `psql-weavejs-pro.postgres.database.azure.com` | `weavejspro` |

  The account is read from `AZURE_STORAGE_CONNECTION_STRING` (`AccountName`)
  and `AZURE_STORAGE_ACCOUNT_NAME`; if both are set they must agree. The env
  files are switched by hand, so check that `.env.pro` has the `weavejspro`
  lines active before a production run, otherwise the tool refuses.
- **Dry run first.** Every dry run prints the table, job and blob counts and
  saves them in `temp/wipe-all/<env>.json` (counts and target only, no
  secrets). A `pro` run needs such a file for the same database and storage
  account, made in the last 60 minutes.
- **Typed confirmation.** For `pro` you must type `pro`, in an interactive
  terminal.
- **Unknown tables.** The tool lists the tables in `public`, `auth` and
  `pgboss`. If one is neither wiped nor kept, a real run stops. Review it, then
  add it to `plan.ts` or use `--allow-unlisted`.
- **Running application.** Active jobs or sessions updated in the last 15
  minutes stop a `dev` or `pro` run (a warning in `local`). Scale the
  application down instead of using `--force`.
- **One transaction.** The tables are emptied with one `TRUNCATE` without
  `CASCADE`. If anything fails, nothing is deleted. Blobs are deleted only
  after the database succeeded, so a failure leaves harmless orphan blobs, and
  the run can be repeated.

## Local and dev share storage

`local` and `dev` use the same storage account, so a blob wipe from `local`
would delete the blobs of dev while its database still points at them. For
that reason `local` skips the blobs unless you pass `--blobs`; the banner says
so. The blobs are wiped at the `dev` step.

## Before you run it

1. **Backup.** The tool does not make backups. Confirm that the Azure Postgres
   server has point-in-time restore and that the storage account has blob
   soft delete or versioning, or take a `pg_dump` and a copy of the storage
   account. Keep the backup for a short window.
2. **Roles.** The database user needs `TRUNCATE` on the tables above and the
   storage key (connection string) must be allowed to list and delete blobs.
3. **Stop the application** (scale to zero) so that no job, session or request
   repopulates the data. The room retention workflow in GitHub Actions can run
   meanwhile, it only fails while the application is down.
4. This must run **before** the migration that enforces one owner per room
   (#204), so its duplicate-owner pre-check finds nothing.

## Procedure

Per environment, in the order local, dev, pro:

1. Test locally against a restored dump (`--env local`).
2. Back up (see above) and scale the application down.
3. Dry run, review the counts, and attach them to the issue.
4. `--execute`. The output ends with `done: everything in scope is empty` and
   the command exits `0`.
5. Run the pending migrations (`npm run db:migrate:local`,
   `db:migrate:dev-env` or `db:migrate:pro-env`).
6. Start the application and check that a new user can sign in and has to
   accept the terms again, and that a room can be created and deleted.

## Tests

```sh
npm test                                   # unit tests
WIPE_TEST_DATABASE_URL=postgres://user:pw@localhost:5432/weave_test \
  npx tsx --test src/actions/wipe-all/database.integration.test.ts
```

The integration test needs a database with all migrations applied, whose name
ends in `_test`, because it empties every table.
