# Spec Delta

## Purpose

Removes all data from a selected environment (local, dev or pro) in one controlled operation, across the database, blob storage and job queues, while keeping the schema, migration history, configuration and encryption keys. The tool is built so that a wrong target or a forgotten flag cannot silently destroy the wrong environment.

## ADDED Requirements

### Requirement: Environment must be selected explicitly
The system SHALL require the operator to select the target environment as one of `local`, `dev` or `pro`, and SHALL refuse to run without it. The system SHALL load the environment settings from the file mapped to the selected environment and SHALL NOT use settings inherited from the shell or from `NODE_ENV` to decide the target.

#### Scenario: Missing environment
- **WHEN** the tool is started without an environment
- **THEN** it exits with an error and touches no data

#### Scenario: Unknown environment
- **WHEN** the tool is started with an environment other than `local`, `dev` or `pro`
- **THEN** it exits with an error and touches no data

#### Scenario: Conflicting environment file
- **WHEN** an environment file is already forced through the shell and it differs from the file mapped to the selected environment
- **THEN** the tool exits with an error and touches no data

### Requirement: Target is shown before anything runs
The system SHALL print the selected environment, the database name, host and port, and the storage account or endpoint before it counts or deletes anything. It SHALL NOT print credentials or connection strings.

#### Scenario: Target banner
- **WHEN** the tool starts for any environment
- **THEN** the first output identifies the environment, database and storage target, with no secrets

### Requirement: Targets must match the selected environment
The system SHALL hold, for each environment, the database host and the storage account it is allowed to touch, and SHALL refuse to run when the resolved targets differ from them. The storage account SHALL be read from the storage settings of the environment file and, when more than one setting names an account, they SHALL agree. Local SHALL only accept a local database host. Dev and pro SHALL only accept the hosts and accounts registered for them.

#### Scenario: Local environment pointing to a remote database
- **WHEN** `local` is selected and the database host is not a local host
- **THEN** the tool exits with an error and touches no data

#### Scenario: Remote environment pointing to a local database
- **WHEN** `dev` or `pro` is selected and the database host is a local host
- **THEN** the tool exits with an error and touches no data

#### Scenario: Pro with the dev storage account
- **WHEN** `pro` is selected and the resolved storage account is the dev account
- **THEN** the tool exits with an error and touches no data

#### Scenario: Dev with the pro storage account
- **WHEN** `local` or `dev` is selected and the resolved storage account is the pro account
- **THEN** the tool exits with an error and touches no data

#### Scenario: Unregistered database host
- **WHEN** `dev` or `pro` is selected and the database host is not the one registered for that environment
- **THEN** the tool exits with an error and touches no data

#### Scenario: Storage settings disagree
- **WHEN** the account named by the connection string differs from the account name setting
- **THEN** the tool exits with an error and touches no data

### Requirement: Dry run is the default
The system SHALL NOT delete anything unless the operator explicitly asks for a real run. Without that request it SHALL only report counts and change nothing.

#### Scenario: Default run
- **WHEN** the tool is started with a valid environment and no execute request
- **THEN** it prints the row count of every table in scope and the blob count of every container in scope, and no data changes

#### Scenario: Dry run is repeatable
- **WHEN** a dry run is executed twice in a row
- **THEN** both report the same counts and no data changes

### Requirement: Unknown tables fail closed
The system SHALL compare the tables in the `public`, `auth` and `pgboss` schemas and the Mastra tables against its list of tables to wipe or keep, and SHALL report any table in none of those lists. A real run SHALL refuse to continue while such a table exists unless the operator explicitly overrides it. `SequelizeMeta` SHALL always be kept.

#### Scenario: Unlisted table found
- **WHEN** a table exists that is neither in scope nor on the keep list
- **THEN** the dry run reports it and a real run exits with an error without deleting anything

#### Scenario: Migration history is kept
- **WHEN** a real run completes
- **THEN** `SequelizeMeta` still has all its rows

### Requirement: Production needs extra confirmation
For `pro`, a real run SHALL require a dry run for the same database and storage target completed recently, and an interactive confirmation typed by the operator that names the environment. The system SHALL refuse to run in production without an interactive terminal.

#### Scenario: No recent dry run
- **WHEN** a real run is requested for `pro` and there is no dry run for that target within the allowed window
- **THEN** the tool exits with an error and touches no data

#### Scenario: Dry run for another target
- **WHEN** the only recent dry run recorded was for a different database or storage target
- **THEN** the tool exits with an error and touches no data

#### Scenario: Wrong confirmation
- **WHEN** the operator types anything other than the environment name at the prompt
- **THEN** the tool exits and touches no data

#### Scenario: Non-interactive production run
- **WHEN** a real run is requested for `pro` without an interactive terminal
- **THEN** the tool exits with an error and touches no data

### Requirement: Running application is detected
The system SHALL check for signs that the application is still running against the target (active queue jobs or recent sessions). In `pro` and `dev` a real run SHALL refuse to continue when it finds them, unless the operator explicitly overrides it. In `local` it SHALL only warn.

#### Scenario: Active jobs in production
- **WHEN** a real run is requested for `pro` and the queue has active jobs
- **THEN** the tool exits with an error and touches no data

#### Scenario: Active jobs locally
- **WHEN** a real run is requested for `local` and the queue has active jobs
- **THEN** the tool warns and continues

### Requirement: All application data is removed
A real run SHALL remove every row from the application tables (`weavejs_room`, `weavejs_page`, `weavejs_task`, `weavejs_image`, `weavejs_video`, `weavejs_template`, `weavejs_thread`, `weavejs_thread_answer`, `weavejs_connection`, `weavejs_ai_chat`, `weavejs_ai_chat_message`, `weavejs_room_user`, `weavejs_room_access`, `weavejs_legal_acceptance`), from `weavejs_notice_acceptance` when it exists, from the auth tables (`user`, `session`, `account`, `verification`) and from the Mastra tables. Tables that do not exist in the environment SHALL be skipped, not treated as errors. The database changes SHALL be applied in a single transaction.

#### Scenario: Data removed
- **WHEN** a real run completes
- **THEN** every table in scope has zero rows

#### Scenario: Superseded table absent
- **WHEN** `weavejs_notice_acceptance` does not exist in the environment
- **THEN** the run continues without error

#### Scenario: Failure rolls back
- **WHEN** a database error occurs during the wipe
- **THEN** no table in scope is left partly wiped

#### Scenario: Legal terms accepted again
- **WHEN** a new user signs in after the wipe
- **THEN** the user has no legal acceptance and must accept the terms

### Requirement: All blob containers are emptied
A real run SHALL delete every blob, including snapshots, in every container the application uses: rooms, images, videos, generated images, exported images, exported PDFs, pages thumbnails, rooms thumbnails, templates images, standalone images, standalone instance image data and presentation images. A container that does not exist SHALL be skipped. The containers themselves SHALL NOT be deleted.

#### Scenario: Blobs removed
- **WHEN** a real run completes
- **THEN** every existing container in scope has no blobs and still exists

#### Scenario: Container absent
- **WHEN** a container in scope does not exist in the storage account
- **THEN** the run continues without error

#### Scenario: Local shares storage with dev
- **WHEN** `local` is selected and the operator has not asked for blobs explicitly
- **THEN** the tool reports that blobs are skipped because the storage is shared with dev, counts and deletes no blobs, and its verification only covers the database and the queue

#### Scenario: Blobs requested locally
- **WHEN** `local` is selected and the operator explicitly asks for blobs
- **THEN** the tool counts and deletes blobs like any other environment

### Requirement: Queued jobs are removed
A real run SHALL remove every pending and scheduled job from the job queue, so no job created before the wipe runs afterwards. The queue schema SHALL be kept.

#### Scenario: No old jobs
- **WHEN** a real run completes
- **THEN** the queue has no pending, scheduled or active jobs from before the wipe

### Requirement: Kept data is untouched
The system SHALL NOT modify the schema, the migration history, the configuration, the PII encryption keys or the blob containers themselves.

#### Scenario: Schema kept
- **WHEN** a real run completes
- **THEN** all tables in scope still exist and later migrations can run against them

### Requirement: Result is verified
After a real run the system SHALL recount every table and container in scope and SHALL exit with a non-zero status if any count is not zero. The output SHALL list the counts before and after, per table and per container, so it can be kept as evidence.

#### Scenario: Everything empty
- **WHEN** all counts are zero after the wipe
- **THEN** the tool exits with status zero and prints the counts before and after

#### Scenario: Something left behind
- **WHEN** a table or container still has data after the wipe
- **THEN** the tool exits with a non-zero status and names what is left

### Requirement: Output has no personal data
The system SHALL NOT print user emails, names or tokens, or blob names that embed user content, in its output.

#### Scenario: Redacted output
- **WHEN** the tool reports counts or errors
- **THEN** the output contains counts and table or container names only, with any email-like value redacted
