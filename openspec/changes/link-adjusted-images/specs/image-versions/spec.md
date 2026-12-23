# Spec Delta

## Purpose

An image made from another image, such as an adjusted or recoloured photo, is linked to its original, so the Images library can show each original once instead of every version.

## ADDED Requirements

### Requirement: Upload can link an image to its original
`POST /{hub}/rooms/:roomId/images` (v2) SHALL accept an optional `parentImageId`. When present it MUST be the id of an image that exists in the same room, otherwise the system SHALL respond 400 and persist neither the file nor a record. When valid, the system SHALL store the image with `operation` `image-adjustment` and the parent link. When absent, the system SHALL behave as before and store the image with `operation` `uploaded` and no parent.

#### Scenario: Valid parent
- **WHEN** a room member uploads an image with a `parentImageId` of an image in the same room
- **THEN** the response is 201 and the stored record has that `parentImageId` and `operation` `image-adjustment`

#### Scenario: Parent does not exist
- **WHEN** the `parentImageId` matches no image in the room
- **THEN** the response is 400, the file is not persisted and no record is created

#### Scenario: Parent in another room
- **WHEN** the `parentImageId` is the id of an image that belongs to a different room
- **THEN** the response is 400, the file is not persisted and no record is created

#### Scenario: Malformed or empty parent
- **WHEN** the `parentImageId` is empty or is not a UUID
- **THEN** the response is 400 and nothing is persisted

#### Scenario: No parent
- **WHEN** a room member uploads an image without `parentImageId`
- **THEN** the response is 201 and the record has `operation` `uploaded` and no parent

### Requirement: Versions link to the original
When the given parent is itself a version, the system SHALL store the parent's original as the link, so every version of an image points to the same original.

#### Scenario: Version of a version
- **WHEN** an image is uploaded with a `parentImageId` of an image that already has a parent
- **THEN** the stored record has the `parentImageId` of that parent's original

### Requirement: Image list shows originals by default
`GET /{hub}/rooms/:roomId/images` (v2) SHALL return only images without a parent, unless the request has `includeVersions=true`, in which case it SHALL return every image of the room. `total` SHALL be counted with the same filter as `items`, so pagination never counts hidden versions.

#### Scenario: Default list hides versions
- **WHEN** a room has an original and two versions of it and a member lists images without `includeVersions`
- **THEN** `items` holds the original only and `total` is 1

#### Scenario: Versions requested
- **WHEN** the member lists images with `includeVersions=true`
- **THEN** `items` holds the original and both versions and `total` is 3

#### Scenario: Versions do not use page slots
- **WHEN** a room has more versions than the page `limit` and a member lists images without `includeVersions`
- **THEN** each page is filled with originals only

### Requirement: Image records expose the link
Image records returned by the v2 image list and the v2 single-image record read SHALL include `parentImageId`, being `null` for an image with no parent.

#### Scenario: List item fields
- **WHEN** a member lists images with `includeVersions=true`
- **THEN** each item has `parentImageId`, set for versions and `null` for originals

### Requirement: Versions follow the room lifecycle
The system SHALL NOT delete versions when their original is deleted, and SHALL remove them with the room through the existing retention sweep.

#### Scenario: Original deleted
- **WHEN** an original image is deleted
- **THEN** its versions are kept, remain hidden from the default list, and are still listed with `includeVersions=true`

### Requirement: Migration is safe to rerun
The migration that adds the link SHALL add the column and index only when missing, and SHALL be reversible.

#### Scenario: Column already exists
- **WHEN** the migration runs on a database that already has `parentImageId`
- **THEN** it succeeds and changes nothing

#### Scenario: Up and down
- **WHEN** the migration is run up and then down
- **THEN** the column and the index are added and then removed
