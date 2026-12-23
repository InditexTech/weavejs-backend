# Spec Delta

## REMOVED Requirements

### Requirement: Room creation requires notice acceptance
**Reason**: Acceptance is now recorded per user and document version at sign-in (`legal-acceptance`), not per room action.
**Migration**: Clients stop sending `acceptedPersonalDataNotice` and `noticeVersion` on `POST /rooms`. Extra fields are ignored, so older clients keep working.

### Requirement: Joining a room requires notice acceptance
**Reason**: Superseded by sign-in acceptance (`legal-acceptance`).
**Migration**: Clients stop sending the acknowledgement fields on `PUT /rooms/access-link/:accessId`. Extra fields are ignored.

### Requirement: Notice version must be accepted
**Reason**: Room requests no longer carry a notice version. Versions are validated at sign-in against the legal documents configuration.
**Migration**: None for clients; the check moves to `POST /api/auth/sign-in/social` and `POST /api/legal/acceptance`.

### Requirement: Acceptance is recorded per event
**Reason**: Room-level records are replaced by per-user, per-document-version records. The `weavejs_notice_acceptance` table is dropped.
**Migration**: Export or back up `weavejs_notice_acceptance` in each environment before the migration runs. No data is carried over: the old rows are per-room events without a document slug and cannot be mapped to the new records.

### Requirement: Re-join by a member writes no record
**Reason**: Room joins no longer write acceptance records.
**Migration**: None.

### Requirement: Enforcement is configurable and fails safe
**Reason**: Replaced by `LEGAL_ACCEPTANCE_REQUIRED` and `LEGAL_DOCUMENTS` (`legal-acceptance`).
**Migration**: Remove `NOTICE_ACCEPTANCE_REQUIRED` and `NOTICE_VERSIONS_ACCEPTED` from every environment, and set `LEGAL_DOCUMENTS` (and `LEGAL_ACCEPTANCE_REQUIRED=false` where enforcement is not wanted yet).

### Requirement: Acceptance records are retained indefinitely
**Reason**: The room-level table is dropped by explicit decision. Retention of the new records is covered by `legal-acceptance`.
**Migration**: Back up the old rows before the migration if they must be kept; the system no longer retains them.
