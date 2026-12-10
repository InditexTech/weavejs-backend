# Design

## Context

Better-auth 1.7.7 runs `POST /api/auth/delete-user` as: check `enabled`, check freshness (`now - session.createdAt >= session.freshAge` gives `SESSION_EXPIRED`), call `beforeDelete(user)`, delete the user (FK cascade on `auth.session` and `auth.account`), call `afterDelete`. A throw in `beforeDelete` aborts before the user is touched. `freshAge` is global to the session config. Login is OAuth only, so there is no password or email path.

The app already has what the erasure needs:
- `room-retention/deleteRoom.ts` deletes a room in FK-safe order inside its own transaction, with `FOR UPDATE SKIP LOCKED` and a `createdAt < cutoff` predicate.
- `room-retention/sequelizeAdapter.ts` exposes the app's Sequelize connection as a `TransactionalPool` (one raw connection per transaction), and `createBlobStore` plus `storageFromAppConfig` build the blob client from the app config.
- `assertKnownRoomTables` fails closed on unknown `roomId` tables.
- `user-metadata.ts` already renders an unresolved `userId` as "Deleted user".

Constraints that shape the approach:
- The auth pool (kysely, `search_path=auth`) and Sequelize are separate connections: no single transaction across both.
- `/api/auth/*` is mounted before the Express routers and before the origin guard.
- On every OAuth callback, `sessionCreateBefore` refuses the session unless validated `accepted` documents are present. A stale-session re-authentication would otherwise force a pending-re-acceptance user to accept the new documents just to delete their account.
- `enforcement-coverage.test.ts` allows `authWithoutLegal` only in the legal router.
- `room_user.role` is a plain `"owner" | "user"`; the single-owner rule is not enforced by the database.

## Goals / Non-Goals

**Goals:**
- One erasure of application data that is atomic and idempotent, run before the auth user is deleted.
- Reuse the retention room deletion instead of duplicating the table order.
- Make re-authentication for deletion possible without accepting documents.
- Fail closed when the schema grows tables the erasure does not know.

**Non-Goals:**
- Compensating logic for the case where application data is erased but the auth delete fails (a retry completes it).
- Waiting for blob deletion before answering.
- Closing live collaboration connections.
- The unique owner index (follow-up change).

## Decisions

### D1: Split `deleteRoom` into an in-transaction core and a wrapper
`deleteRoomWithin(client, roomId, cutoff?)` runs the existing `SELECT ... FOR UPDATE SKIP LOCKED` and the delete order without `BEGIN/COMMIT`, and returns `deleted | skipped`. `deleteRoom(pool, roomId, cutoff)` stays as the wrapper (connect, `BEGIN`, call, `COMMIT`/`ROLLBACK`), so retention behaves as before. With no `cutoff` the `createdAt` predicate is omitted.
- The account deletion opens one raw connection, one transaction, and calls the core for every owned room, so all rooms and the membership rows commit or roll back together.
- A `skipped` result throws and rolls everything back, because the room is still owned.
- Alternative: one transaction per room. Rejected: not atomic, and the issue asks for a single transaction.
- Alternative: copy the table list into the new module. Rejected: drift between two delete orders is how data gets left behind.

### D2: Erasure steps, inside the transaction
```
BEGIN
  assertKnownRoomTables(client)
  owned  = SELECT roomId FROM weavejs_room_user WHERE userId=$1 AND role='owner'
  owners = SELECT pageId per owned room; presentationModeId from presentationMode tasks
  for each owned room: deleteRoomWithin(client, roomId)   -- skipped => throw
  DELETE FROM weavejs_room_user   WHERE userId=$1
  DELETE FROM weavejs_room_access WHERE userId=$1
COMMIT
```
- Rooms of any status are selected, so archived rooms are deleted. Every room where the user has the owner role is deleted, which also covers the case of two owners.
- `weavejs_legal_acceptance` is not touched, and authored content in rooms of others is not touched.
- The blob owners (`roomId`, `pageId`s, `presentationModeId`s) are read before the delete, because the rows are gone afterwards and blob names derive from them (see `containers.ts`).
- Rerunning finds no owned rooms and no membership rows and succeeds, which gives retry safety.

### D3: Wire it as `beforeDelete`, audit in `afterDelete`
`user.deleteUser = { enabled: true, beforeDelete, afterDelete }` and `session.freshAge = 300` (5 minutes). `beforeDelete` creates a random event id, logs the start, runs D2 and starts the blob cleanup (D4) after commit. `afterDelete` logs completion. A throw in `beforeDelete` logs the failure and aborts the request with an error, leaving the user in place.
- The order is fixed by better-auth: if the auth delete fails after the commit, the user stays with an empty account and the request can be repeated (D2 is idempotent). This is accepted and documented, no compensation.
- Alternative: our own Express endpoint that deletes the auth user directly. Rejected: it bypasses the freshness check and session cleanup that better-auth already provides.
- `freshAge` is global but only gates credential-related endpoints, none of which apply to an OAuth-only app.
- Alternative: `freshAge: 0`. Rejected: a hijacked session could delete the account with no re-authentication.

### D4: Blob cleanup after commit, not awaited
After the commit, a background task deletes blobs by prefix with the app's blob store (the retention `createBlobStore`, configured through `storageFromAppConfig`):
- containers keyed by `<roomId>/...`: list with `prefix = "<roomId>/"` and delete;
- the rooms container: `<pageId>` and `<pageId>-image-fallback` (and legacy `<roomId>`);
- the room thumbnails container: `<roomId>`;
- the presentation images container: `<presentationModeId>/...`.
Errors are logged and counted, never thrown into the request. The existing sweep deletes whatever is left, after its grace period (`blobGraceHours`); the delay of the fallback is accepted.
- Alternative: await the blobs. Rejected: a room with many blobs makes the request slow and a storage outage would block deletion for no privacy benefit.
- Alternative: leave everything to the sweep. Rejected by the issue (delete "now").

### D5: Re-authentication with a server-trusted `delete-account` intent
`legalSignInBefore` accepts `additionalData.intent === "delete-account"` with no `accepted`. It skips `validateAccepted` and stores `{ legalIntent: "delete-account" }` through `addOAuthServerContext`, the same mechanism that carries `legalAccepted`. At the callback, `legalSessionBefore` reads the intent from the OAuth state, not from the client. If the intent is set and `accepted` is absent, it creates the session only when the user already has at least one acceptance record, without writing records; otherwise it refuses the session as today.
- This keeps the invariant that every account has accepted something: a new user cannot use the intent to get an account without accepting.
- The session is not a privilege: all normal routes sit behind `auth`, which enforces the pending re-acceptance, so the session only opens deletion and the preview.
- Alternative: make the frontend send `accepted` on re-auth. Rejected: deleting would force acceptance of new terms.
- Alternative: skip legal for any re-auth. Rejected: lets new accounts avoid acceptance.
- `idToken` stays rejected with or without the intent.

### D6: Preview route in the legal router
`GET /api/legal/account-deletion/preview` with `cors, session, authWithoutLegal`. The legal router is already the one place allowed to use `authWithoutLegal`, so `enforcement-coverage.test.ts` keeps its rule. It runs one query over owned rooms (id, name, any status). The deletion itself is better-auth's route, which is not behind `auth`, so it is not blocked by a pending re-acceptance.

### D7: Rate limits
An Express limiter is mounted on `/api/auth/delete-user` before `toNodeHandler`, keyed by session user id (client address without a session), 5 per 15 minutes, reusing the pattern in `api-rate-limit.ts`. The preview route gets its own, more permissive limiter. The limiter needs the session, so it resolves it the same way the `session` middleware does.

### D8: No raw user id in the audit log
Entries carry an event id (random UUID) and counts: rooms deleted, memberships removed, blobs deleted or failed. The user id is an identifier of the person being erased, so it is not logged. If correlation is ever needed, an HMAC of the id can be added without changing the specs.

### D9: Guards against forgetting tables
`assertKnownRoomTables` runs inside the transaction. A new test queries `information_schema.columns` for `userId` in the `public` schema and compares with an explicit list of tables classified as deleted by this feature (membership, access), left untouched (task, thread, thread answer), or retained (legal acceptance). A new unclassified table fails the test.

## Risks / Trade-offs

- [Application data erased, auth delete fails] → the user remains and the request is repeated; the erasure is idempotent. Documented.
- [Two owners of one room, one deletes their account] → the room is deleted for both, as the issue specifies. Mitigation: the owner unique index as a follow-up, after checking production for duplicates.
- [A live collaboration connection writes to a room while it is deleted] → the foreign keys fail the statement, the transaction rolls back, the retry completes. Closing connections is out of scope.
- [Another process (retention) holds a room lock] → `SKIP LOCKED` reports a skip, the deletion fails with an error and the user can retry.
- [Blobs remain after a storage error] → the sweep removes them after its grace period.
- [The intent flow broadens a session-creation path] → limited to users with prior acceptance, the session grants no route access beyond deletion and preview, and `idToken` remains rejected.
- [Frontend contract] → the frontend must send `intent: "delete-account"` and no `accepted` on re-auth after `SESSION_EXPIRED`; the proposal states it.

## Migration Plan

No database migration. Deploy the backend, then release the frontend that calls the preview and `delete-user` endpoints. Rollback: disable `deleteUser` (remove the config); nothing persists apart from rows already deleted by users.
