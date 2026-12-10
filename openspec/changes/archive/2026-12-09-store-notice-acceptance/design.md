# Design

## Context

Create and join are two controllers in `code/src/api/v1/controllers/rooms/`: `postRoom.ts` (creates room and owner membership in one Sequelize transaction) and `putRoomAccess.ts` (validates the access code, returns `200` early for existing members, otherwise creates a `user` membership in a transaction). Config is a zod schema in `code/src/config/config.ts` fed from env vars. Models are defined in `code/src/database/models/` and registered in `database.ts`; schema changes ship as Sequelize migrations in `code/migrations/`. Room retention deletes rooms, so the acceptance table must be independent of rooms. See proposal.md for motivation.

## Goals / Non-Goals

**Goals:**
- One shared validation used by both endpoints, so they cannot drift.
- Record written atomically with the membership.
- Fail-safe configuration.

**Non-Goals:**
- No read, export or admin API; no purge or retention period; no deduplication by user and version.

## Decisions

**Table `weavejs_notice_acceptance`**, columns `id` (uuid pk), `userId`, `roomId`, `action` (`create`|`join`), `noticeVersion`, `acceptedAt` (timestamptz, default now), plus an index on `userId`. No foreign keys to `weavejs_room` or user tables, so room deletion and retention never cascade into it. Alternative: extend `weavejs_room_user` with acceptance columns. Rejected: its key is `(roomId, userId)`, so it holds one row per member and cannot keep history; and it is deleted with the room.

**Atomicity**: the insert goes inside the transaction, next to `createRoomUser`, and receives the transaction explicitly. The existing controllers called `transaction(async () => ...)` without passing the transaction to the queries and the project does not enable Sequelize CLS, so those writes were not actually transactional. `createRoom`, `createRoomUser` and the new insert therefore take an optional `{ transaction }`, and the controllers respond after the transaction commits instead of inside it.

**Retention schema guard**: `assertKnownRoomTables` aborts the retention run on any table with a `roomId` column it does not know. The new table has one, so it is registered in a `RETAINED_ROOM_TABLES` set that the guard accepts and the delete order never touches.

**Shared validator**: one helper (zod schema plus a function returning a typed 400 result) used by both controllers. It returns two distinct messages: acknowledgement missing/false, and version not accepted. Request shape: `acceptedPersonalDataNotice` boolean, `noticeVersion` non-empty string.

**Ordering in the join controller**: run the body validation first, before the access-code lookup, so the contract is the same for new members and existing members (spec: existing member without acceptance gets 400). The early `200` return for existing members stays and writes nothing.

**Unknown version is rejected even with enforcement off.** With the flag off, absent fields are tolerated, but a present-and-wrong version is a client bug and storing it would make records untrustworthy. When the flag is off and the version is valid but the boolean is absent/false, no record is written.

**Config**: `NOTICE_ACCEPTANCE_REQUIRED` parsed so only explicit `false`/`0`/`no`/`off` (case-insensitive) disables it; unset or anything else means on. `NOTICE_VERSIONS_ACCEPTED` split on commas, trimmed, empties dropped. Startup fails when enforcement is on and the list is empty. Read through a memoized `getNoticeConfig()`, which `setupApp()` calls once so the API fails at startup. It is deliberately not part of `getServiceConfig()`, which workload jobs and the Mastra studio also call.

**Database controller** `createNoticeAcceptance` in `code/src/database/controllers/notice-acceptance.ts`, with a model in `models/notice-acceptance.ts` registered in both `defineXModel` lists in `database.ts`.

## Risks / Trade-offs

- [Old clients break when enforcement is on by default] -> deploy with `NOTICE_ACCEPTANCE_REQUIRED=false`, ship the frontend, then enable.
- [Notice update needs a config change and deploy] -> list allows old and new versions to overlap during rollout.
- [Table grows unbounded] -> accepted; retention is a legal decision and is out of scope. One small row per join or create.
- [Records kept forever may conflict with erasure requests] -> out of scope, owned by legal; absence of FKs keeps the data model simple to change later.
- [Flag off and fields absent leaves rooms without a record] -> expected during the transition window only.

## Migration Plan

1. Deploy migration (additive: new table and index only) with the code, `NOTICE_ACCEPTANCE_REQUIRED=false`, `NOTICE_VERSIONS_ACCEPTED` set to the current notice version.
2. Release the frontend that sends the fields.
3. Remove the override so enforcement is on.

Rollback: set the flag off; the table can stay. Reverting the migration drops recorded acceptances, so avoid it once records exist.
