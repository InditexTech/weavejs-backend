# account-deletion Specification

## Purpose

Lets a signed-in user erase their account and personal data from the product, with a preview of what will be deleted, a retry-safe erasure and a clear rule for what is removed and what is kept.

## Requirements

### Requirement: Account deletion is enabled behind a fresh session
The system SHALL allow a signed-in user to delete their own account through `POST /api/auth/delete-user`. The request SHALL be accepted only when the session is fresh, meaning it was created no more than 5 minutes before the request. For a session that is not fresh the system SHALL reject the request with the `SESSION_EXPIRED` error and SHALL NOT delete any data. The system SHALL NOT require a password or an email confirmation.

#### Scenario: Fresh session
- **WHEN** a user whose session is 1 minute old requests account deletion
- **THEN** the account and its data are deleted

#### Scenario: Stale session
- **WHEN** a user whose session is 10 minutes old requests account deletion
- **THEN** the response is an error with code `SESSION_EXPIRED` and no data is deleted

#### Scenario: No session
- **WHEN** a client without a session requests account deletion
- **THEN** the request is rejected and no data is deleted

### Requirement: Deletion preview
The system SHALL expose `GET /api/legal/account-deletion/preview`, available to a signed-in user whether or not a legal re-acceptance is pending. It SHALL return the rooms where the calling user has the `owner` role, each with its id and name, and their count. It SHALL include rooms of every status, including archived rooms. It SHALL NOT return rooms owned by other users. It SHALL NOT modify any data.

#### Scenario: User owns rooms
- **WHEN** a user who owns two rooms, one of them archived, requests the preview
- **THEN** the response lists both rooms with id and name and a count of 2

#### Scenario: User owns no rooms
- **WHEN** a user who only joined rooms of others requests the preview
- **THEN** the response lists no rooms and a count of 0

#### Scenario: Legal re-acceptance pending
- **WHEN** a user with a pending legal re-acceptance requests the preview
- **THEN** the response is the preview and not the re-acceptance error

#### Scenario: No session
- **WHEN** a client without a session requests the preview
- **THEN** the response is 401

### Requirement: Rooms owned by the user are deleted
When a user deletes their account, the system SHALL delete every room where the user has the `owner` role, whatever the room's status or age, and every row that references that room: pages, memberships, access codes, tasks, images, videos, templates, threads and answers, AI chats and messages, and connections. The system SHALL NOT assume a room has a single owner: each room where the user has the `owner` role is deleted.

#### Scenario: Owned rooms deleted
- **WHEN** a user who owns two rooms deletes their account
- **THEN** both rooms and all rows referencing them no longer exist

#### Scenario: Recent and archived rooms
- **WHEN** the user owns a room created one minute ago and an archived room created a year ago
- **THEN** both are deleted

#### Scenario: Room locked by another process
- **WHEN** one of the owned rooms cannot be deleted because another process is deleting it
- **THEN** the account deletion fails, no data is deleted and the user still exists

### Requirement: Memberships in rooms of others are removed
When a user deletes their account, the system SHALL delete the user's membership and room access rows in every room where the user does not have the `owner` role. The rooms themselves SHALL remain.

#### Scenario: Joined room
- **WHEN** a user who joined a room owned by someone else deletes their account
- **THEN** the user has no membership or access row in that room and the room still exists

### Requirement: Content in rooms of others is left untouched
The system SHALL NOT modify or delete threads, answers, tasks, images or videos authored by the deleted user in rooms the user does not own. Such content SHALL keep its `userId` and SHALL be shown as authored by a deleted user.

#### Scenario: Authored thread in another room
- **WHEN** a user who wrote a thread in a room owned by someone else deletes their account
- **THEN** the thread remains unchanged and is shown as written by "Deleted user"

### Requirement: Legal acceptance records are kept
The system SHALL NOT delete or modify the legal acceptance records of the deleted user.

#### Scenario: Acceptance records after deletion
- **WHEN** a user deletes their account
- **THEN** their acceptance records still exist

### Requirement: Authentication data is removed
After a successful deletion the system SHALL hold no `auth.user`, `auth.session` or `auth.account` rows for the user.

#### Scenario: Auth rows removed
- **WHEN** a user deletes their account
- **THEN** no user, session or account row remains for them and their session cookie no longer authenticates

### Requirement: Deletion is retry-safe
The system SHALL erase the application data of an account in one database transaction before the authentication data is deleted. If the erasure fails, no application data SHALL be deleted, the user SHALL remain, and repeating the request SHALL complete the deletion. If the authentication data cannot be deleted after the application data was erased, the user SHALL remain and repeating the request SHALL succeed.

#### Scenario: Failure during erasure
- **WHEN** one statement of the erasure fails
- **THEN** the transaction is rolled back, the user and all their application data remain, and the response is an error

#### Scenario: Retry after failure
- **WHEN** the request is repeated after a failure
- **THEN** the deletion completes

#### Scenario: Retry after partial deletion
- **WHEN** the application data was erased but the authentication data deletion failed, and the request is repeated
- **THEN** the repeated request succeeds and the user is deleted

### Requirement: Unknown user-keyed tables are not left behind silently
The system SHALL fail the deletion, deleting nothing, when the database has a table with a `roomId` column that the deletion does not know about. A test SHALL fail when a table with a `userId` column is not classified as deleted, left untouched or retained.

#### Scenario: Unknown room table
- **WHEN** a new table with a `roomId` column exists and a user requests deletion
- **THEN** the deletion fails and no data is deleted

#### Scenario: Unclassified user table
- **WHEN** a new table with a `userId` column is added without being classified
- **THEN** the automated test suite fails

### Requirement: Blobs of deleted rooms are removed
After the database transaction commits, the system SHALL delete the stored blobs that belong to the deleted rooms, their pages and their presentation modes, without making the response wait for it. A failure deleting blobs SHALL NOT fail or undo the account deletion and SHALL be logged. Blobs that were not deleted SHALL remain removable by the existing blob sweep.

#### Scenario: Blobs removed
- **WHEN** a user who owns a room with uploaded images deletes their account
- **THEN** the images of that room are deleted from storage

#### Scenario: Blob deletion fails
- **WHEN** storage is unavailable while blobs are deleted
- **THEN** the account deletion still succeeds and the remaining blobs are removed by the next blob sweep

### Requirement: Deletion endpoints are rate limited
The system SHALL limit `POST /api/auth/delete-user` to 5 requests per user in 15 minutes, and the preview endpoint to its own limit, and SHALL answer 429 beyond the limit. When the request has no session the key SHALL be the client address.

#### Scenario: Limit exceeded
- **WHEN** a user sends a sixth deletion request within 15 minutes
- **THEN** the response is 429 and the request is not processed

### Requirement: Deletion is audited without personal data
The system SHALL log when a deletion starts and when it completes or fails. Each entry SHALL contain a random event id and counts of deleted rooms, removed memberships and deleted blobs. Entries SHALL NOT contain the user id, name, email, room names or any other personal data.

#### Scenario: Completed deletion
- **WHEN** an account deletion completes
- **THEN** a log entry with an event id and counts exists and contains no user identifier

### Requirement: Deletion is available while a legal re-acceptance is pending
A user with a pending legal re-acceptance SHALL be able to delete their account, including re-authenticating for it, without accepting the pending documents.

#### Scenario: Pending re-acceptance
- **WHEN** a user with a pending re-acceptance re-authenticates for deletion and requests it
- **THEN** the account is deleted and no new acceptance record is written
