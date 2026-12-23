# Spec Delta

## ADDED Requirements

### Requirement: Remove-background can use a stored image
When the v2 remove-background request has no `image`, the system SHALL use the stored file of the `imageId` in the path as input. It SHALL respond 404 when the room has no completed image with that id or its file is missing, and 400 when the stored file is not a readable image. In both cases it SHALL NOT create a job, task or image record. The 15 MB limit of the request payload does not apply to stored files.

#### Scenario: Stored image
- **WHEN** a member requests background removal of an image of the room without `image`
- **THEN** the response is 200 with a `jobId` and the result is made from the stored file

#### Scenario: Unknown image or image of another room
- **WHEN** the `imageId` matches no image of the room and the request has no `image`
- **THEN** the response is 404 and nothing is created

#### Scenario: Image not ready
- **WHEN** the image is not completed, or its file is missing
- **THEN** the response is 404 and nothing is created

#### Scenario: Stored file is not an image
- **WHEN** the stored file cannot be decoded
- **THEN** the response is 400 and nothing is created

## MODIFIED Requirements

### Requirement: Remove-background payload shape is validated
When the v2 remove-background request has an `image`, the endpoint SHALL validate its shape (`image.dataBase64`, `image.contentType`, optional `image.replaceImage`) and the base64 size limit applied by the v1 image endpoints, and SHALL respond 400 when it is invalid.

#### Scenario: Missing image object
- **WHEN** the request body has no `image` object
- **THEN** no payload validation error is returned and the stored image is used

#### Scenario: Invalid image object
- **WHEN** the request body has an `image` that is not a valid image object
- **THEN** the response is 400 with a JSON error and the process keeps serving requests

#### Scenario: Oversized payload
- **WHEN** `image.dataBase64` exceeds the configured maximum length
- **THEN** the response is 400
