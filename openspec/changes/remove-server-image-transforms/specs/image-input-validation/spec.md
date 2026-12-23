# Spec Delta

## MODIFIED Requirements

### Requirement: Image payloads are validated before job creation
For the image operations remove-background and image upload, the system SHALL decode the supplied image and confirm it is a readable image with positive width and height before creating a job, task or image record.

#### Scenario: Undecodable image
- **WHEN** a member submits an image operation whose `dataBase64` is not a decodable image
- **THEN** the response is 400 with a JSON error body, no job is enqueued, and no task or image row is created

#### Scenario: Empty image data
- **WHEN** a member submits an image operation whose `dataBase64` decodes to zero bytes
- **THEN** the response is 400 and nothing is persisted

#### Scenario: Valid image
- **WHEN** a member submits an image operation with a decodable image
- **THEN** the job is created as before and the response is 200 with a `jobId`
