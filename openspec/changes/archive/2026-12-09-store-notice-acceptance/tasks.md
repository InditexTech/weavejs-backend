# Tasks

## 1. Configuration

- [x] 1.1 Add `NOTICE_ACCEPTANCE_REQUIRED` (on unless explicitly false) and `NOTICE_VERSIONS_ACCEPTED` (comma list) to `code/src/config/config.ts`, failing startup when enforcement is on and the list is empty; verify with config unit tests for unset, false, empty list and multi-version cases
- [x] 1.2 Add both variables to `code/.env.example` and verify they appear with a short description

## 2. Data layer

- [x] 2.1 Add a Sequelize migration creating `weavejs_notice_acceptance` (`id`, `userId`, `roomId`, `action`, `noticeVersion`, `acceptedAt`) with an index on `userId` and no foreign keys; verify `up` and `down` run against a local database
- [x] 2.2 Add the model `code/src/database/models/notice-acceptance.ts`, register it in both lists in `code/src/database/database.ts`, and add `createNoticeAcceptance` in `code/src/database/controllers/notice-acceptance.ts`; verify with a test that a record round-trips

## 3. Validation

- [x] 3.1 Implement the shared request validator (acknowledgement flag, version, accepted-list check, enforcement on/off rules, two distinct 400 messages); verify unit tests cover each scenario in the spec requirements "Room creation requires notice acceptance", "Notice version must be accepted" and "Enforcement is configurable and fails safe"

## 4. Create room

- [x] 4.1 Validate in `postRoom.ts` before any write and insert the `create` record inside the existing transaction; verify tests for 400 cases, successful create writing one record, and no record when the transaction fails

## 5. Join room

- [x] 5.1 Validate in `putRoomAccess.ts` before the access-code lookup, insert the `join` record inside the membership transaction, keep the existing-member early `200` with no write; verify tests for new member with and without acceptance, existing member with and without acceptance, and the same user joining two rooms producing two records

## 6. Retention independence

- [x] 6.1 Verify that deleting a room and running room retention leave acceptance records untouched (test against the delete controller and the retention workflow)

## 7. Documentation

- [x] 7.1 Document the new request fields on `POST /rooms` and `PUT /rooms/access-link/:accessId`, the 400 responses and the two env vars in `README.md`, and add a `CHANGELOG.md` entry noting the breaking default; verify the README text matches the spec
- [x] 7.2 Note the rollout order (backend with enforcement off, then frontend, then enforcement on) in the README; verify it matches design.md

## 8. Integration

- [x] 8.1 Run `npm run lint`, type-check and the full test suite from `code/`, and `openspec validate store-notice-acceptance`; verify all pass
