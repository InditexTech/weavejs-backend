# Tasks

## 1. Room deletion core (room-retention)

- [x] 1.1 Extract `deleteRoomWithin(client, roomId, cutoff?)` from `src/actions/room-retention/deleteRoom.ts` (no `BEGIN/COMMIT`, `createdAt` predicate only when `cutoff` is given) and make `deleteRoom` a wrapper around it; verify the existing `retention.integration.test.ts` and `sweep.test.ts` still pass unchanged
- [x] 1.2 Add integration tests in `retention.integration.test.ts` style: a recent room is deleted without a cutoff, a locked room returns `skipped`, and two rooms deleted in one transaction roll back together when the second fails; verify with `RETENTION_TEST_DATABASE_URL` set
- [x] 1.3 Update `src/actions/room-retention/README.md` with the optional cutoff and the in-transaction use; verify the text matches the code

## 2. Erasure of application data

- [x] 2.1 Create the account-deletion module (for example `src/lib/account-deletion/`) with `deleteUserData(db, userId)`: one raw connection and transaction, `assertKnownRoomTables`, select owned rooms of any status, collect `pageId`s and `presentationModeId`s, call `deleteRoomWithin` (throw on `skipped`), delete the user's `weavejs_room_user` and `weavejs_room_access` rows, commit; verify it returns the room ids and blob owners
- [x] 2.2 Add integration tests against PostgreSQL: owned rooms (including archived and recent) deleted with all rows, memberships in other rooms removed, content authored in others' rooms and `weavejs_legal_acceptance` unchanged, a locked room aborts and leaves everything, and a second run succeeds; verify the tests pass
- [x] 2.3 Add the `userId` classification test (deleted: `weavejs_room_user`, `weavejs_room_access`; left: `weavejs_task`, `weavejs_thread`, `weavejs_thread_answer`; retained: `weavejs_legal_acceptance`) that fails on an unclassified table; verify it passes and fails when a table is removed from the list

## 3. Blob cleanup

- [x] 3.1 Implement `deleteRoomBlobs(store, containers, owners)` that deletes by prefix or name in every container as listed in design D4 and returns counts, reusing `createBlobStore` and `storageFromAppConfig`; verify with unit tests on an in-memory `BlobStore` covering each container kind
- [x] 3.2 Run it after commit without awaiting it, catching and logging errors; verify with a unit test that a failing store neither throws nor affects the result of the erasure

## 4. Better-auth wiring and audit

- [x] 4.1 In `src/lib/auth.ts` enable `user.deleteUser` with `beforeDelete` (event id, erasure, background blobs) and `afterDelete`, and set `session.freshAge` to 300 seconds; verify with a test that a stale session gets `SESSION_EXPIRED` and a failure in `beforeDelete` leaves the user in place
- [x] 4.2 Add the audit log entries (start, completed, failed) with event id and counts only; verify with a test that no entry contains the user id, name, email or room names
- [x] 4.3 Add an integration test in `auth-flow.integration.test.ts` style: delete a user, then verify no `auth.user`, `auth.session` or `auth.account` rows remain, owned rooms are gone, legal rows remain, and a retry after an induced auth-delete failure succeeds

## 5. Re-authentication with the delete intent (legal-acceptance)

- [x] 5.1 In `src/lib/legal/sign-in.ts` accept `additionalData.intent === "delete-account"` without `accepted`, store it through `addOAuthServerContext`, keep rejecting `idToken` and any other intent value; verify with unit tests in `sign-in.test.ts` for each scenario of the delta spec
- [x] 5.2 In `src/lib/legal/session.ts` create the session for the intent only when the user already has an acceptance record, without writing records, and refuse it otherwise; verify with unit tests in `session.test.ts` (prior acceptance, new user, intent absent)
- [x] 5.3 Add to `src/lib/account-deletion/account-deletion.integration.test.ts` (real auth schema, same flow as `auth-flow.integration.test.ts`): a user with a pending re-acceptance re-authenticates with the intent, deletes the account and no new acceptance record is written; a new user with the intent gets no session; verify the tests pass
- [x] 5.4 Update the legal documentation (`docs` or the legal README, as already used for the acceptance flow) with the intent and the frontend contract (send the intent, no `accepted`, after `SESSION_EXPIRED`); verify the documented request shape matches the tests

## 6. Preview endpoint and rate limits

- [x] 6.1 Add `GET /account-deletion/preview` to `src/api/legal/router.ts` with `cors, session, authWithoutLegal` and a controller returning owned rooms (id, name, count, any status); verify with a controller unit test and a router test that a pending re-acceptance does not block it and no session gets 401
- [x] 6.2 Add the deletion and preview rate limiters in `src/middlewares/api-rate-limit.ts`, mount the deletion limiter on `/api/auth/delete-user` before `toNodeHandler` in `src/app.ts`; verify with a test in `api-rate-limit.test.ts` that the sixth request in the window gets 429
- [x] 6.3 Confirm `src/api/legal/enforcement-coverage.test.ts` still passes with the new route and adjust only if its route counts change

## 7. Documentation and final checks

- [x] 7.1 Document what is erased, what is left and what is deferred to the blob sweep (no backup or log windows) as input for the Privacy Policy, in the repository docs next to the legal documentation; verify it matches the specs
- [x] 7.2 Run `npm run lint`, the type check and the full test suite including the PostgreSQL integration tests; verify all pass
- [x] 7.3 Run `openspec validate account-data-deletion --strict`; verify it reports no errors
