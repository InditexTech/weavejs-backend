# workloads-database-credentials Specification

## Purpose

Define how the background job system authenticates to the database with short-lived cloud credentials, so that jobs keep working for the whole life of the process.

## Requirements

### Requirement: Job system survives database credential expiry
When the database is configured with cloud credentials, the background job system SHALL obtain a current credential each time it opens a database connection, and SHALL keep the same job instances, queues and workers for the life of the process.

#### Scenario: Job started after the first credential expired
- **WHEN** the credential the job system used at startup has expired and a job is enqueued
- **THEN** the job system opens its new connections with a fresh credential and the job is enqueued

#### Scenario: Workers keep processing after expiry
- **WHEN** the credential from startup has expired and a queued job is available
- **THEN** the registered worker for that queue still picks up and processes the job

### Requirement: Credential failures are visible
If a fresh credential cannot be obtained, the job system SHALL report an error for the operation that needed the connection instead of using an expired credential silently.

#### Scenario: Credential provider fails
- **WHEN** the credential provider fails while a connection is being opened
- **THEN** the operation fails with an error that is logged
