# Proposal

## Why

Users have no way to delete their account and data from the showcase (issue #204, backend for team-osozaratec#657). Better-auth `deleteUser` is off, and the `weavejs_*` tables hold `userId` without a foreign key to `auth.user`, so deleting only the auth user would leave personal data behind. Privacy rights (erasure) require a complete, retry-safe path.

## What Changes

- Enable better-auth `user.deleteUser` with a short session `freshAge`, so a stale session answers `SESSION_EXPIRED` and the frontend re-authenticates with the provider.
- Add a `beforeDelete` hook that erases the user's application data in one Sequelize transaction before better-auth deletes the user. It is idempotent: on any failure the user still exists and the request can be repeated.
  - Delete every room where the user has the `owner` role, whatever its status, with all its data.
  - Delete the user's `weavejs_room_user` and `weavejs_room_access` rows in all other rooms.
  - Leave content authored in rooms owned by others untouched, and keep `weavejs_legal_acceptance` rows.
- Split the room-retention `deleteRoom` into a transaction-free `deleteRoomWithin(client, roomId, cutoff?)` and the existing wrapper. The `cutoff` becomes optional. A skipped (locked) room makes account deletion fail.
- Delete the blobs of the deleted rooms after commit, fire-and-forget, with the existing blob sweep as fallback.
- Add `GET` deletion-preview endpoint in the legal router (owned rooms with id and name, and count) behind `session` + `authWithoutLegal`.
- Allow re-authentication for deletion while a legal re-acceptance is pending: `sign-in/social` accepts a server-trusted `delete-account` intent, and the callback skips the acceptance write only for users that already have acceptance records.
- Add a rate limit on the preview and `/api/auth/delete-user` endpoints, and an audit log of the deletion event without PII (counts and a random event id, no raw user id).
- Add fail-closed guards: reuse `assertKnownRoomTables`, and a test that classifies every `userId` column as deleted, left or retained.
- Document what is erased, what stays and what is deferred to the sweep, as input for the Privacy Policy. Backup and log windows are out of scope.

Out of scope: disconnecting live collaboration connections, data export, and the optional partial unique index on `weavejs_room_user` (separate follow-up change).

## Capabilities

### New Capabilities
- `account-deletion`: deletion preview, authenticated and fresh-session account deletion, application data erasure rules, retry safety, blob cleanup, rate limiting and audit logging.

### Modified Capabilities
- `room-retention`: room deletion can run without an age cutoff and inside a caller-provided transaction, while retention behavior stays unchanged.
- `legal-acceptance`: social sign-in with the `delete-account` intent is allowed without `accepted` documents for users that already have acceptance records, and no new records are written for it.

## Impact

- Code: `src/lib/auth.ts`, `src/lib/legal/{sign-in,session,auth-hooks}.ts`, `src/actions/room-retention/{deleteRoom,database,tables}.ts`, `src/app.ts` (rate limit before the auth handler), `src/middlewares/api-rate-limit.ts`, a new account-deletion module and route, `src/api/legal/enforcement-coverage.test.ts`.
- API: new `GET` preview endpoint, newly enabled `POST /api/auth/delete-user`, new optional sign-in intent. The frontend must send the intent and no `accepted` on re-auth after `SESSION_EXPIRED`.
- Data: rows deleted in `weavejs_*` tables and `auth.*`; blobs deleted in storage containers. No schema migration.
- Dependencies: none new.
