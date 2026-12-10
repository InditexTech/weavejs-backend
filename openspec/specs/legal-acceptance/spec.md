# legal-acceptance Specification

## Purpose

Records, per user and document version, the acceptance of the Terms and the Privacy Policy given at social sign-in, and requires re-acceptance when a document changes materially, so there is evidence of acceptance and protected routes are only served to users who accepted the current material versions.

## Requirements

### Requirement: Legal documents are configured and validated at startup
The system SHALL read the known legal documents from configuration (`LEGAL_DOCUMENTS`, JSON). For each document slug the configuration SHALL list its versions in order, oldest first, and each version SHALL declare whether it is material. The slugs SHALL be `legal-notice` and `privacy-policy`. The service SHALL refuse to start when enforcement is on and the configuration is missing, malformed, has a slug other than the two above, lacks either slug, has a slug with no versions, or has duplicate versions within a slug. The service SHALL also refuse to start when enforcement is on and the database layer (`features.threads`) is off. Enforcement SHALL be on unless `LEGAL_ACCEPTANCE_REQUIRED` is explicitly set to a false value.

#### Scenario: Valid configuration
- **WHEN** enforcement is on and the configuration lists both slugs with at least one version each
- **THEN** the service starts

#### Scenario: Missing configuration
- **WHEN** enforcement is on and `LEGAL_DOCUMENTS` is unset or empty
- **THEN** the service fails at startup with a configuration error

#### Scenario: Unknown or duplicate entries
- **WHEN** enforcement is on and the configuration has an unknown slug or a duplicate version within a slug
- **THEN** the service fails at startup with a configuration error

#### Scenario: Database layer off
- **WHEN** enforcement is on and `features.threads` is off
- **THEN** the service fails at startup with a configuration error

#### Scenario: Variable unset
- **WHEN** `LEGAL_ACCEPTANCE_REQUIRED` is not set
- **THEN** enforcement is on

#### Scenario: Enforcement off
- **WHEN** `LEGAL_ACCEPTANCE_REQUIRED` is set to a false value
- **THEN** the service starts without the legal configuration, sign-in does not require an acceptance, and protected routes never answer `LEGAL_REACCEPTANCE_REQUIRED`

### Requirement: Social sign-in requires the current documents
When enforcement is on, the system SHALL reject `POST /api/auth/sign-in/social` with 400 unless `additionalData.accepted` contains exactly one entry for each configured slug, and each entry's version is the latest version of that slug. The system SHALL reject the request with 400, and no session SHALL be created, when the body carries an `idToken`. A rejected request SHALL NOT start the provider redirect. The error SHALL state whether documents are missing, a slug is unknown, or a version is not current. As the only exception, a request whose `additionalData.intent` is `delete-account` and that carries no `accepted` SHALL be allowed to start the provider redirect; the intent SHALL be carried through the redirect as a server-trusted value and SHALL NOT be read again from the client at the callback. A request that carries both the intent and `accepted` SHALL have `accepted` validated as for any other sign-in.

#### Scenario: Current versions accepted
- **WHEN** a client starts social sign-in with both slugs at their latest versions
- **THEN** the request succeeds and the provider redirect starts

#### Scenario: Acceptance missing
- **WHEN** a client starts social sign-in without `additionalData.accepted` and without the delete intent
- **THEN** the response is 400 stating the documents must be accepted and no redirect starts

#### Scenario: One document missing
- **WHEN** a client sends only one of the two slugs
- **THEN** the response is 400 and no redirect starts

#### Scenario: Unknown slug
- **WHEN** a client sends a slug that is not configured
- **THEN** the response is 400 stating the slug is unknown

#### Scenario: Outdated or unknown version
- **WHEN** a client sends a version that is not the latest for its slug
- **THEN** the response is 400 stating the version is not current

#### Scenario: Identity token bypass
- **WHEN** a client sends `idToken` in the body, with or without `accepted` or the intent
- **THEN** the response is 400 and no session is created

#### Scenario: Delete intent without documents
- **WHEN** a client starts social sign-in with `additionalData.intent` equal to `delete-account` and no `accepted`
- **THEN** the provider redirect starts

#### Scenario: Unknown intent
- **WHEN** a client sends an `additionalData.intent` with any other value and no `accepted`
- **THEN** the response is 400 stating the documents must be accepted

### Requirement: Acceptance is recorded when the session is created
The system SHALL store one acceptance record per document when a social sign-in creates a session. Each record SHALL contain the user id taken from the created session, the document slug, the document version, the action `accept`, and a timestamp set by the server. The documents and versions SHALL come from the values validated at sign-in start and carried through the provider redirect, never from values read again from the client at the callback. The records of one sign-in SHALL be written in one transaction. If the records cannot be written, or the validated values are missing at the callback, the system SHALL NOT create a session. A record that already exists for the same user, slug and version SHALL NOT be duplicated and SHALL NOT cause the sign-in to fail. The system SHALL NOT store IP address, user agent or device data in these records. When the sign-in carried the server-trusted `delete-account` intent and no documents, the system SHALL create the session without writing records if the user already has at least one acceptance record, and SHALL NOT create a session otherwise.

#### Scenario: First sign-in
- **WHEN** a user signs in with both documents accepted
- **THEN** two records exist for the user, one per slug, with the accepted versions, action `accept` and a server timestamp, and a session exists

#### Scenario: Repeated sign-in
- **WHEN** the same user signs in again accepting the same versions
- **THEN** the number of records for the user is unchanged and the sign-in succeeds

#### Scenario: New versions on later sign-in
- **WHEN** the same user signs in accepting newer versions
- **THEN** records for the newer versions are added and the older records remain

#### Scenario: Write failure
- **WHEN** writing the records fails
- **THEN** no session is created and no partial set of records remains

#### Scenario: Missing validated values at callback
- **WHEN** the provider callback arrives without validated acceptance values and without the delete intent
- **THEN** no session is created and the client is redirected to the error URL with an error code

#### Scenario: No device data
- **WHEN** a record is stored
- **THEN** it holds no IP address, user agent or device identifier

#### Scenario: Delete intent by a user who accepted before
- **WHEN** a user with older acceptance records signs in with the delete intent and no documents
- **THEN** a session exists and the number of acceptance records for the user is unchanged

#### Scenario: Delete intent by a new user
- **WHEN** a user with no acceptance records signs in with the delete intent and no documents
- **THEN** no session is created and the client is redirected to the error URL with an error code

### Requirement: Acceptance status endpoint
The system SHALL expose `GET /api/legal/acceptance/status` to a signed-in user and SHALL answer 200 with `{ "upToDate": boolean, "pending": [{ "slug": string, "version": string }] }`. A document SHALL be pending for the user when the latest material version of its slug is newer, in the configured order, than the newest version of that slug the user has accepted, or when the user has accepted none. The version reported SHALL be the latest version of the slug. `upToDate` SHALL be true exactly when `pending` is empty. A version without `material: true` SHALL NOT make a document pending. The endpoint SHALL answer 401 without a session and SHALL NOT answer `LEGAL_REACCEPTANCE_REQUIRED`.

#### Scenario: Up to date
- **WHEN** a user has accepted the latest version of both slugs
- **THEN** the response is `{ "upToDate": true, "pending": [] }`

#### Scenario: Material version published
- **WHEN** a newer version marked material is published for a slug the user accepted at an older version
- **THEN** `pending` contains that slug with the latest version and `upToDate` is false

#### Scenario: Non-material version published
- **WHEN** a newer version not marked material is published and the user accepted the previous material version
- **THEN** `pending` is empty and `upToDate` is true

#### Scenario: Material version already accepted
- **WHEN** a non-material version follows a material version that the user accepted
- **THEN** `pending` is empty

#### Scenario: User with no records
- **WHEN** a signed-in user has no acceptance records
- **THEN** `pending` contains both slugs with their latest versions

#### Scenario: No session
- **WHEN** the request has no valid session
- **THEN** the response is 401

#### Scenario: Enforcement off
- **WHEN** enforcement is off and a signed-in user calls the status endpoint
- **THEN** the response is `{ "upToDate": true, "pending": [] }`

### Requirement: Re-acceptance endpoint
The system SHALL expose `POST /api/legal/acceptance` to a signed-in user. The body SHALL contain `accepted`, a list of `{ slug, version }`. The system SHALL apply the same validation as sign-in for slugs and versions, except that it SHALL require entries only for the slugs currently pending for the user. On success the system SHALL store one record per entry with the session user id, action `reaccept` and a server timestamp, and SHALL answer 200 with the same body as the status endpoint. Requests SHALL be subject to the same CORS and mutating-request origin rules as `/api/v1`. The endpoint SHALL answer 401 without a session and SHALL NOT answer `LEGAL_REACCEPTANCE_REQUIRED`.

#### Scenario: Re-accept pending document
- **WHEN** a user with a pending slug posts that slug at its latest version
- **THEN** a record with action `reaccept` is stored and the response shows no pending document

#### Scenario: Pending slug missing
- **WHEN** a user with a pending slug posts a body that does not include it
- **THEN** the response is 400 and no record is stored

#### Scenario: Outdated version
- **WHEN** a user posts a version that is not the latest for its slug
- **THEN** the response is 400 and no record is stored

#### Scenario: Unknown slug
- **WHEN** a user posts a slug that is not configured
- **THEN** the response is 400 and no record is stored

#### Scenario: Repeated post
- **WHEN** a user posts the same accepted versions twice
- **THEN** the number of records is unchanged by the second post and the response is 200

#### Scenario: Foreign origin
- **WHEN** a browser request comes from an origin outside the allowed list
- **THEN** the request is rejected as for other mutating routes

#### Scenario: No session
- **WHEN** the request has no valid session
- **THEN** the response is 401

#### Scenario: Enforcement off
- **WHEN** enforcement is off and a signed-in user posts to the endpoint
- **THEN** the response is 404 with code `LEGAL_ACCEPTANCE_DISABLED` and no record is stored

### Requirement: Protected routes require current acceptance
When enforcement is on, the system SHALL answer 403 with the error code `LEGAL_REACCEPTANCE_REQUIRED` on every route that requires a signed-in user while at least one document is pending for that user. The status endpoint, the re-acceptance endpoint, the account deletion preview, account deletion and sign-out SHALL NOT be blocked. Internal requests that carry an internal credential and have no user SHALL NOT be blocked. Routes that do not require a session SHALL NOT be blocked. The response body SHALL include the pending documents in the same shape as the status endpoint. Connections and tool sessions already open when a document becomes pending SHALL NOT be closed, and their next request that requires a session SHALL be answered with the same 403.

#### Scenario: Pending re-acceptance
- **WHEN** a signed-in user with a pending document calls a protected route
- **THEN** the response is 403 with code `LEGAL_REACCEPTANCE_REQUIRED` and the pending documents

#### Scenario: Up to date user
- **WHEN** a signed-in user with no pending document calls a protected route
- **THEN** the route behaves as before

#### Scenario: Exempt routes
- **WHEN** a user with a pending document calls the status endpoint, the re-acceptance endpoint, the account deletion preview, account deletion or sign-out
- **THEN** the call is not blocked

#### Scenario: Internal request
- **WHEN** a request carries a valid internal credential and has no session
- **THEN** it is not blocked

#### Scenario: Room tool session
- **WHEN** a user with an open tool session has a document become pending and then calls the session-protected tool endpoint
- **THEN** the response is 403 with code `LEGAL_REACCEPTANCE_REQUIRED`

#### Scenario: After re-acceptance
- **WHEN** the user re-accepts the pending documents and calls a protected route
- **THEN** the route behaves as before

#### Scenario: Enforcement off
- **WHEN** enforcement is off
- **THEN** protected routes are never answered with `LEGAL_REACCEPTANCE_REQUIRED`

### Requirement: Acceptance records are append-only and outlive the account
The system SHALL keep acceptance records indefinitely and SHALL NOT update or delete them in normal operation. The records SHALL NOT reference the user by a foreign key, so deleting a user, a session or a room SHALL NOT delete or alter them. The records SHALL be queryable by user id. The system SHALL NOT expose any endpoint that reads or lists the records other than the status of the calling user.

#### Scenario: User deleted
- **WHEN** a user account is deleted
- **THEN** the user's acceptance records remain

#### Scenario: Room retention
- **WHEN** room retention deletes a room
- **THEN** no acceptance record is deleted

#### Scenario: Records by user
- **WHEN** an operator queries the records by user id
- **THEN** all acceptances of that user are returned

#### Scenario: No listing endpoint
- **WHEN** any client looks for an API that lists acceptance records
- **THEN** none exists
