# Spec Delta

## ADDED Requirements

### Requirement: A room can be deleted without an age limit
The system SHALL support deleting a room regardless of its age when the deletion is requested explicitly for that room, such as the deletion of the account of its owner. Scheduled retention runs SHALL keep deleting only rooms older than the retention limit. A room that is being deleted by another process SHALL be reported as not deleted, and not as deleted.

#### Scenario: Recent room deleted on explicit request
- **WHEN** an explicit deletion targets a room created one minute ago
- **THEN** the room and its data are deleted

#### Scenario: Scheduled run unchanged
- **WHEN** a scheduled run finds a room created 6 days ago
- **THEN** the room is not touched

#### Scenario: Room locked by another process
- **WHEN** an explicit deletion targets a room that another process is already deleting
- **THEN** the room is reported as not deleted

### Requirement: Room deletion can join a caller transaction
The system SHALL be able to delete several rooms, and other rows chosen by the caller, in a single transaction, so that either all of them are deleted or none is. When rooms are deleted inside a caller transaction, a failure SHALL leave every room intact.

#### Scenario: All or nothing across rooms
- **WHEN** an owner's second room fails to delete inside a transaction that already deleted the first
- **THEN** the transaction rolls back and both rooms remain

#### Scenario: Retention unchanged
- **WHEN** a scheduled run deletes a room
- **THEN** the room is deleted in its own transaction as before, and one failing room does not stop the others
