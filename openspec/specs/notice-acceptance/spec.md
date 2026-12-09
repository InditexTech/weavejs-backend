# notice-acceptance Specification

## Purpose

Requires users to acknowledge the personal-data notice when creating or joining a room, and keeps a permanent record of each acceptance so it can be produced on request.

## Requirements

### Requirement: Room creation requires notice acceptance
When notice enforcement is on, the system SHALL reject `POST /rooms` with 400 unless the body contains `acceptedPersonalDataNotice` equal to `true` and a `noticeVersion` that is in the accepted versions list. A rejected request SHALL NOT create a room, a membership, or an acceptance record.

#### Scenario: Flag missing
- **WHEN** an authenticated user posts a valid room without `acceptedPersonalDataNotice`
- **THEN** the response is 400 with a message stating the notice must be accepted, and no room is created

#### Scenario: Flag false
- **WHEN** an authenticated user posts a room with `acceptedPersonalDataNotice: false`
- **THEN** the response is 400 and no room is created

#### Scenario: Version missing
- **WHEN** an authenticated user posts a room with `acceptedPersonalDataNotice: true` and no `noticeVersion`
- **THEN** the response is 400 and no room is created

#### Scenario: Accepted
- **WHEN** an authenticated user posts a valid room with `acceptedPersonalDataNotice: true` and an accepted `noticeVersion`
- **THEN** the room is created with the user as owner, as before

### Requirement: Joining a room requires notice acceptance
When notice enforcement is on, the system SHALL reject `PUT /rooms/access-link/:accessId` with 400 unless the body contains `acceptedPersonalDataNotice` equal to `true` and a `noticeVersion` that is in the accepted versions list. This validation SHALL run for every call, including a call by a user who is already a member. A rejected request SHALL NOT add a membership or write an acceptance record.

#### Scenario: New member without acceptance
- **WHEN** a non-member sends a valid access code without `acceptedPersonalDataNotice: true`
- **THEN** the response is 400 and the user does not become a member

#### Scenario: Existing member without acceptance
- **WHEN** an existing member sends a valid access code without `acceptedPersonalDataNotice: true`
- **THEN** the response is 400

#### Scenario: Accepted join
- **WHEN** a non-member sends a valid access code with `acceptedPersonalDataNotice: true` and an accepted `noticeVersion`
- **THEN** the user becomes a member with role `user`, as before

### Requirement: Notice version must be accepted
The system SHALL reject a create or join request with 400 and a message distinct from the missing-acknowledgement message when `noticeVersion` is present but not in the accepted versions list. This SHALL apply whether or not notice enforcement is on.

#### Scenario: Unknown version with enforcement on
- **WHEN** a request carries `acceptedPersonalDataNotice: true` and `noticeVersion` not in the list
- **THEN** the response is 400 stating the notice version is not accepted

#### Scenario: Unknown version with enforcement off
- **WHEN** enforcement is off and a request carries a `noticeVersion` not in the list
- **THEN** the response is 400 stating the notice version is not accepted

### Requirement: Acceptance is recorded per event
The system SHALL store one acceptance record for each create or join that adds a room or a membership. The record SHALL contain the session user id, the room id, the action (`create` or `join`), the `noticeVersion`, and the acceptance timestamp. The record SHALL be written in the same transaction as the room and membership rows, so a membership never exists without its record and a failed transaction leaves no record. Records SHALL be append-only: the system SHALL NOT deduplicate by user or version.

#### Scenario: Create writes a record
- **WHEN** a user creates room R accepting notice version V
- **THEN** a record exists with the user id, `R`, action `create`, `V` and a timestamp

#### Scenario: Join writes a record
- **WHEN** a non-member joins room R accepting notice version V
- **THEN** a record exists with the user id, `R`, action `join`, `V` and a timestamp

#### Scenario: Same user joins two rooms
- **WHEN** the same user joins two different rooms accepting the same version
- **THEN** two records exist

#### Scenario: Failed transaction
- **WHEN** creating the room or membership fails
- **THEN** no acceptance record is stored

### Requirement: Re-join by a member writes no record
The system SHALL return `200` with the existing membership, and SHALL NOT write an acceptance record, when an existing member calls the join endpoint with a valid access code and a valid acknowledgement.

#### Scenario: Member re-joins
- **WHEN** an existing member of room R calls the join endpoint with valid fields
- **THEN** the response is 200 with the existing membership and the number of records is unchanged

### Requirement: Enforcement is configurable and fails safe
The system SHALL enforce notice acceptance unless `NOTICE_ACCEPTANCE_REQUIRED` is explicitly set to a false value. When enforcement is off, the system SHALL NOT reject requests for a missing or false acknowledgement, and SHALL record an acceptance only when the request carries `acceptedPersonalDataNotice: true` and an accepted `noticeVersion`. The accepted versions SHALL come from `NOTICE_VERSIONS_ACCEPTED`, a comma-separated list. The service SHALL refuse to start when enforcement is on and the list is empty or unset.

#### Scenario: Variable unset
- **WHEN** `NOTICE_ACCEPTANCE_REQUIRED` is not set
- **THEN** enforcement is on

#### Scenario: Enforcement off, fields absent
- **WHEN** enforcement is off and a create request has no acknowledgement fields
- **THEN** the room is created and no acceptance record is written

#### Scenario: Enforcement off, fields valid
- **WHEN** enforcement is off and a create request has `acceptedPersonalDataNotice: true` and an accepted version
- **THEN** the room is created and an acceptance record is written

#### Scenario: Empty list with enforcement on
- **WHEN** enforcement is on and `NOTICE_VERSIONS_ACCEPTED` is empty or unset
- **THEN** the service fails at startup with a configuration error

### Requirement: Acceptance records are retained indefinitely
The system SHALL keep acceptance records indefinitely. Deleting a room, removing a membership, or running room retention SHALL NOT delete or alter them. The records SHALL be queryable by user id so that all acceptances of one user can be produced on request. The system SHALL NOT expose any endpoint that reads or lists acceptance records.

#### Scenario: Room deleted
- **WHEN** a room with acceptance records is deleted
- **THEN** its acceptance records remain

#### Scenario: Retention run
- **WHEN** room retention deletes a room
- **THEN** its acceptance records remain

#### Scenario: Records by user
- **WHEN** an operator queries the records by user id
- **THEN** all of that user's create and join acceptances are returned

#### Scenario: No read endpoint
- **WHEN** any client looks for an API to read acceptance records
- **THEN** none exists
