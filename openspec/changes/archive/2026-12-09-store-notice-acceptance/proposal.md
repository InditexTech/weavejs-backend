## Why

The frontend (weavejs-frontend#242) asks users to accept the personal-data notice before creating or joining a room, but the check lives only in the browser. Nothing reaches the backend and nothing is stored, so there is no evidence that a user accepted, and a client can skip the checkbox entirely. The backend must enforce the acceptance and keep a durable record of it (issue #200).

## What Changes

- `POST /rooms` and `PUT /rooms/access-link/:accessId` accept `acceptedPersonalDataNotice` (boolean) and `noticeVersion` (string) in the body.
- When enforcement is on, either request is rejected with 400 if `acceptedPersonalDataNotice` is not `true`, or if `noticeVersion` is missing or not in the configured list of accepted versions.
- Each real create or join writes one append-only acceptance record (user, room, action, notice version, timestamp) in the same transaction as the room/membership rows.
- A re-join by an existing member is validated like any other join (400 if invalid) but returns `200` and writes no record.
- New table `weavejs_notice_acceptance`, with no foreign keys to room or user and an index on `userId`. Records are kept indefinitely; nothing purges them, including room retention deletion.
- New env vars: `NOTICE_ACCEPTANCE_REQUIRED` (default on; off means do not reject, but still record valid fields when sent) and `NOTICE_VERSIONS_ACCEPTED` (comma-separated list). An unknown version is rejected even when enforcement is off.
- **BREAKING**: with enforcement on (the default), clients that do not send the new fields can no longer create or join rooms.

## Capabilities

### New Capabilities
- `notice-acceptance`: enforcement of the personal-data notice acknowledgement on room create and join, the accepted-version check, the append-only acceptance record, and its retention.

### Modified Capabilities
<!-- None. room-access covers realtime/export/standalone routes, not room create/join. -->

## Impact

- Code: `code/src/api/v1/controllers/rooms/postRoom.ts`, `postRoomAccess.ts`'s sibling `putRoomAccess.ts`, `code/src/config/config.ts`, new model and database controller under `code/src/database/`, model registration in `code/src/database/database.ts`, new Sequelize migration.
- Data: one new table, grows with every create/join, never purged.
- Config/deploy: two new env vars; the frontend must send the new fields, so roll out with `NOTICE_ACCEPTANCE_REQUIRED` off until the frontend is live, then turn it on.
- Docs: README note on the request fields and env vars; CHANGELOG entry.
- Out of scope: read/export endpoints, admin or legal access, retention period or purge job, per-user-and-version deduplication. Retrieval on request is a manual database query by `userId`.
