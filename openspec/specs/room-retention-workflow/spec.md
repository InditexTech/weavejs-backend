# room-retention-workflow Specification

## Purpose

Define what the scheduled room retention workflow reports when the backend does not accept or finish a run, so failures can be diagnosed from the workflow log alone.

## Requirements

### Requirement: Unexpected backend answers are explained
When the retention backend answers a start or read request with a status the workflow does not handle, the workflow SHALL fail and SHALL print the status together with the message of the response body, without printing the retention token.

#### Scenario: Backend answers 500 when starting
- **WHEN** the start request returns HTTP 500 with a JSON `message`
- **THEN** the workflow fails and its error output contains `500` and that message

#### Scenario: Response body is not JSON
- **WHEN** the unexpected response body is empty or not JSON
- **THEN** the workflow fails and its error output contains the status and a note that no message was returned

#### Scenario: Token is never printed
- **WHEN** the workflow prints a response body or any error
- **THEN** the retention token does not appear in the output
