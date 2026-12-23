# Spec Delta

## MODIFIED Requirements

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
