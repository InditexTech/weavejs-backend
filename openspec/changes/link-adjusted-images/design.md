# Design

## Context

`weavejs_image` (model `ImageModel`) has a composite key (`roomId`, `imageId`) and a string `operation` column, so a new operation value needs no migration. v2 `postUploadImage` validates `imageId`, checks the file does not exist, decodes the image, persists the file, then creates the record. v2 `getImages` calls `getRoomImages` and `getTotalRoomImages` with `since`, `limit` and `offset`. The v1 image routes list from blob storage and are untouched. See proposal.md for motivation.

## Goals / Non-Goals

**Goals:**
- One library entry per original, with pagination that counts originals only.
- Reject bad parents before any file is written.

**Non-Goals:**
- Deleting versions individually (undo history, copies and templates may still reference them).
- An `adjust-image` job or MCP tool running `applyImageAdjustments` server side (later, separate change).
- Changing exports, v1 routes, or AI image operations, which still create separate entries.

## Decisions

**Plain nullable column, no foreign key.** Deleting an original must keep versions (they stay hidden), and the composite key makes a self-reference awkward. Alternative: foreign key with `SET NULL`; rejected because it would make orphaned versions reappear in the library. The index on (`roomId`, `parentImageId`) serves the default `IS NULL` filter and version lookups.

**Flat families.** On upload, the parent is read with `getImage`. If it has a `parentImageId`, that value is stored instead. Alternative: store the given id and walk chains on read; rejected as it complicates the list filter. The SDK keeps `originalImageId` on the node, so clients normally send the root anyway.

**Validate before persisting.** In `postUploadImage`, a present `parentImageId` must be a UUID and `getImage({ roomId, imageId: parentImageId })` must return a row, otherwise 400. It runs after the existing `imageId` check and before the exists check and persist, so a rejected request leaves nothing behind. An empty string counts as present and is rejected. An absent field (undefined) means no parent.

**Same filter for list and total.** `getRoomImages` and `getTotalRoomImages` take `includeVersions` (default false). When false, they add `parentImageId: null` to the where clause. `getImages` reads `includeVersions === "true"`; any other value is false. `parentImageId` is added to the attributes of `getRoomImages` and `getImage`.

**Operation value.** `"image-adjustment"` is added to `ImageOperation`. `createImage` callers elsewhere pass `parentImageId: null`, since `ImageAttributes` gains `parentImageId: string | null`.

**Migration.** New file in `code/migrations/` following `20260519142300-feature-image-templates.cjs`: `describeTable` and add the column only if missing, add the index only if missing (check `showIndex`). `down` removes the index and the column when present.

## Risks / Trade-offs

- [New code reads the column before migrating] → Document in the PR: run `db:migrate` before deploying. I found no automatic migration step in the deploy workflow.
- [Parent deleted, versions orphaned and hidden] → Accepted: hidden until the room is removed by retention. Files linger until then.
- [Image copied from another room carries a foreign `originalImageId`] → The backend returns 400; the frontend must retry without a parent (tracked in weavejs-frontend#266).
- [Race: parent deleted between check and insert] → No foreign key, so the record is created. Same outcome as deleting later, accepted.
- [Existing records have no value] → The column is null, so they all remain visible as originals.
