# Proposal

## Why

The frontend (inditex/team-osozaratec#654) adds an unchecked-by-default checkbox before social sign-in to accept the Terms and acknowledge the Privacy Policy, but nothing is sent or stored, so there is no evidence of acceptance and no way to require re-acceptance when a document changes materially. Today the only recorded acceptance is the per-room personal-data notice from #200, which is the wrong granularity: the acceptance belongs to the user and the document version, recorded at sign-in. Tracked in InditexTech/weavejs-backend#202, which supersedes #200.

## What Changes

- **Sign-in carries the acceptance**: a `before` hook on `POST /api/auth/sign-in/social` validates `additionalData.accepted` (`[{ slug, version }]`) against the configured documents, rejects bodies with `idToken` (they create a session without the OAuth redirect and would bypass the check), and stores the validated list as trusted OAuth server context so it survives the provider redirect.
- **Evidence is written with the session**: `databaseHooks.session.create.before` reads the trusted context and writes one `weavejs_legal_acceptance` row per document in one transaction (`ON CONFLICT DO NOTHING`). If this fails or the context is missing, no session is created.
- **New table** `weavejs_legal_acceptance` (user id, document slug, document version, action `accept`|`reaccept`, accepted at). No foreign key to the user, so evidence outlives the account. No IP, user agent or device data. No `source` column: it would be the only client-declared value in an evidence table.
- **Document versions from config**: `LEGAL_DOCUMENTS` (JSON, ordered list per slug with `version` and `material`), validated at startup. A document is pending for a user when its latest material version is newer than the version the user accepted.
- **Endpoints** under `/api/legal` (next to `/api/auth`, with CORS and the origin guard applied): `GET /acceptance/status` returns `{ upToDate, pending }`; `POST /acceptance` records re-acceptance (`action: reaccept`) for a signed-in user.
- **Enforcement**: the `auth` middleware answers `403` with code `LEGAL_REACCEPTANCE_REQUIRED` while a re-acceptance is pending. The two legal endpoints use a variant without the check. Controlled by `LEGAL_ACCEPTANCE_REQUIRED` (default on). The API refuses to start when enforcement is on and `features.threads` (the database layer) is off.
- **BREAKING: #200 is removed.** `POST /rooms` and `PUT /rooms/access-link/:accessId` stop requiring `acceptedPersonalDataNotice` and `noticeVersion` (extra fields are ignored, so older frontends keep working). `NOTICE_ACCEPTANCE_REQUIRED` and `NOTICE_VERSIONS_ACCEPTED` are removed. A new migration drops `weavejs_notice_acceptance`; the existing rows, which are acceptance evidence, are destroyed, so each environment needs an export or backup first.
- **Room retention**: `RETAINED_ROOM_TABLES` becomes empty (the safeguard mechanism stays) and its tests get a different fixture table.
- Known limit, documented not solved: open Web PubSub sockets and MCP sessions are not re-checked until they reconnect.
- Non-goals: room-level evidence (a `roomId` column can be added later if Legal asks), a read endpoint for the records, closing live sockets.

## Capabilities

### New Capabilities
- `legal-acceptance`: acceptance of the Terms and Privacy Policy versions is carried through social sign-in and recorded per user and document version; status and re-acceptance endpoints; `403 LEGAL_REACCEPTANCE_REQUIRED` enforcement on protected routes; configuration and startup rules.

### Modified Capabilities
- `notice-acceptance`: removed entirely (all requirements REMOVED). Replaced by `legal-acceptance`. This includes the requirement that room-level records are retained indefinitely, which no longer applies because the table is dropped.

## Impact

- `code/src/lib/auth.ts`: new `hooks.before`, extended `databaseHooks.session.create.before`.
- `code/src/middlewares/auth.ts` (plus a variant for the legal endpoints), new `code/src/lib/legal/` (config, validation, repository), new `/api/legal` router mounted in `code/src/app.ts` with CORS and origin guard.
- `code/migrations/`: create `weavejs_legal_acceptance`; drop `weavejs_notice_acceptance`.
- Removed: `code/src/config/notice.ts`, `database/models|controllers/notice-acceptance*`, `api/v1/controllers/rooms/noticeAcceptance*`, notice handling in `postRoom.ts` and `putRoomAccess.ts`, the startup call in `app.ts`, config entries in `config/config.cjs`.
- `code/src/actions/room-retention/tables.ts` and its tests.
- `CHANGELOG.md` (BREAKING), env docs.
- Rollout: back up `weavejs_notice_acceptance` before the drop; ship the backend before the frontend; every environment with `features.threads` off must set `LEGAL_ACCEPTANCE_REQUIRED=false` or enable threads; existing users get `403 LEGAL_REACCEPTANCE_REQUIRED` on their first request after enforcement is on, so the frontend re-accept flow must exist first.
- Overlaps: `room-retention` (touches the same table list) and `align-express-types` (the `Request.session` type lives in `lib/auth.ts`).
- Open questions for Legal (not blockers): retention period and who may read the records; which versions are material (set per version in config).
