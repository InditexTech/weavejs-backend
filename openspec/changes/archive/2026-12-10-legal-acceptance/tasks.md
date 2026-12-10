# Tasks

## 1. Legal configuration

- [x] 1.1 Add `code/src/lib/legal/config.ts` with `parseLegalConfig(env)` and `getLegalConfig()`: parse `LEGAL_DOCUMENTS` (ordered versions with `material` per slug `legal-notice` and `privacy-policy`) and `LEGAL_ACCEPTANCE_REQUIRED` (default on); fail on missing, malformed, unknown or missing slug, empty or duplicate versions. Verify with `config.test.ts` covering each scenario of the "configured and validated at startup" requirement.
- [x] 1.2 Add the pending-status function in `code/src/lib/legal/status.ts` (latest material version vs newest accepted version, user with no records, accepted versions no longer in config). Verify with `status.test.ts` covering material, non-material, already accepted and empty-record cases.
- [x] 1.3 Call `getLegalConfig()` from `setupApp()` in `code/src/app.ts` and fail when enforcement is on and `features.threads` is off; remove the `getNoticeConfig()` call. Verify with a test of the startup check (threads off with enforcement on fails; enforcement off starts).
- [x] 1.4 Document `LEGAL_DOCUMENTS` and `LEGAL_ACCEPTANCE_REQUIRED` next to the existing env/config docs (and `config/config.cjs` if it lists env vars) and verify the example value parses with `parseLegalConfig`.

## 2. Storage

- [x] 2.1 Add the migration creating `weavejs_legal_acceptance` (STRING id, `userId`, `documentSlug`, `documentVersion`, `action`, `acceptedAt`, timestamps, unique on user+slug+version, index on `userId`, no foreign keys). Verify `up` and `down` run against a local database.
- [x] 2.2 Add the Sequelize model `code/src/database/models/legal-acceptance.ts`, register it in `database.ts` (both setup branches), and add `code/src/database/controllers/legal-acceptance.ts` with: insert-many in one transaction with `ON CONFLICT DO NOTHING`, and list-by-user. Verify with an integration test (insert, repeat is a no-op, failed transaction leaves no rows, query by user id) in the style of the existing `*.integration.test.ts`.

## 3. Sign-in hooks

- [x] 3.1 Add `code/src/lib/legal/sign-in.ts` with the `before` hook logic for `/sign-in/social`: validate `additionalData.accepted` against the latest versions, reject `idToken` and malformed bodies with `APIError` 400 and a message that says missing, unknown slug or outdated version, then call `addOAuthServerContext`. Verify with unit tests for every "Social sign-in requires the current documents" scenario.
- [x] 3.2 Extend `databaseHooks.session.create.before` in `code/src/lib/auth.ts` (keeping the IP/user agent nulling): on the OAuth callback read `getOAuthState().serverContext`, write the rows through the controller from 2.2, return `false` when the context is missing or the write fails. Register `hooks.before` from 3.1. Verify with unit tests using a fake state and controller for first sign-in, repeated sign-in, newer versions, write failure and missing context.
- [x] 3.3 Add an end-to-end style test of the sign-in flow if the repo has an auth test harness; otherwise add a manual verification note to the task result with the exact steps (start sign-in with and without `accepted`, with `idToken`, complete callback, count rows). Verify by running the steps against a local instance.

## 4. Endpoints and enforcement

- [x] 4.1 Extend `code/src/middlewares/auth.ts`: after the 401 and internal-request checks, answer `403 { code: "LEGAL_REACCEPTANCE_REQUIRED", error, pending }` when enforcement is on and documents are pending; export `authWithoutLegal` that keeps only the 401 and internal checks. Verify with `auth.test.ts` for pending, up to date, internal request, no session and enforcement off.
- [x] 4.2 Add `code/src/api/legal/router.ts` with `GET /api/legal/acceptance/status` and `POST /api/legal/acceptance` (validation as in the spec, only pending slugs required, `action: reaccept`, idempotent), using `getCorsMiddleware`, the body parser, the origin guard, `session` and `authWithoutLegal`. Mount it in `app.ts` next to `/api/auth/*`. Verify with router tests for every scenario of the status and re-acceptance requirements, including 401, foreign origin and repeated post.
- [x] 4.3 Add a test asserting that the legal endpoints and sign-out stay reachable while a re-acceptance is pending, and that the versioned routes and `/mcp-rooms` answer 403 for the same user. Verify the test passes.

## 5. Remove the #200 room-level acceptance

- [x] 5.1 Remove the acknowledgement handling from `postRoom.ts` and `putRoomAccess.ts` and delete `api/v1/controllers/rooms/noticeAcceptance.ts` and its tests; update `postRoom.test.ts` and `putRoomAccess.test.ts` so creating and joining work without the fields and extra fields are ignored. Verify with `npm test` for those files and a grep showing no remaining `acceptedPersonalDataNotice` or `noticeVersion` in `code/src`.
- [x] 5.2 Delete `config/notice.ts` (+ test), `database/models/notice-acceptance.ts`, `database/controllers/notice-acceptance.ts` (+ integration test), the `defineNoticeAcceptanceModel` calls in `database.ts`, and the notice entries in `config/config.cjs`. Verify with `npm run typecheck` and a grep for `notice` showing only history and docs.
- [x] 5.3 Add the migration dropping `weavejs_notice_acceptance` and its index (`down` recreates the empty table). Verify `up` then `down` locally and that the room-retention action still starts.
- [x] 5.4 Update `room-retention/tables.ts` so `RETAINED_ROOM_TABLES` is empty, and switch the fixtures in `safeguards.test.ts` and `sequelize.integration.test.ts` to a throwaway table created inside the test. Verify the room-retention tests pass.
- [x] 5.5 Add the BREAKING entry to `CHANGELOG.md` replacing the #200 entry, and write the rollout note (backup, env variables, ordering) in the docs next to the env documentation. Verify the note lists every step of the design's migration plan.

## 6. Integration checks

- [x] 6.1 Run `npm run lint`, `npm run typecheck` and `npm test` in `code/` and verify all pass.
- [x] 6.2 Run `openspec validate legal-acceptance --strict` and verify it passes.
- [x] 6.3 Manually verify against a local instance: sign-in without and with `accepted`, 403 after publishing a material version in `LEGAL_DOCUMENTS`, re-accept through `POST /api/legal/acceptance`, no 403 afterwards, and `LEGAL_ACCEPTANCE_REQUIRED=false` disables both checks.
