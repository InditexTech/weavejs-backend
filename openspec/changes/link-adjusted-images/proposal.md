# Proposal

## Why

The showcase will let users adjust and recolour photos (SDK: InditexTech/weavejs#1363, showcase: InditexTech/weavejs-frontend#266). Each **Apply** uploads a new image through the v2 upload, so every Apply adds another entry to the Images library. The backend does not record which image a new one was made from, so the library cannot show one entry per original. Hiding versions in the browser is not enough: the list is paginated (`limit` 20), so hidden versions would still use page slots. See InditexTech/weavejs-backend#227.

## What Changes

- An image record can point to the image it was made from (`parentImageId`).
- `POST /{hub}/rooms/:roomId/images` (v2) accepts an optional `parentImageId`. When valid, the image is stored with `operation: "image-adjustment"` and linked to the original. An invalid parent is rejected with 400 before the file is saved. Without it, behaviour is unchanged.
- `GET /{hub}/rooms/:roomId/images` (v2) lists only originals by default. `?includeVersions=true` lists every image. Every item and `total` follow the same filter, and every item returns `parentImageId`.
- The single-image record read returns `parentImageId`.
- New nullable column `parentImageId` on `weavejs_image`, with an index on (`roomId`, `parentImageId`), added by a migration that tolerates databases that already have it.
- Versions are not deleted one by one. They leave with the room through the existing retention sweep. Deleting an original leaves its versions hidden.
- No change to exports: an adjusted file is an ordinary room image served and signed like any other.

## Capabilities

### New Capabilities
- `image-versions`: linking an image to the original it was made from, and listing originals only by default.

### Modified Capabilities

None. `image-input-validation` covers payload decoding; parent validation is part of the new capability.

## Impact

- `code/migrations/` (new migration), `code/src/database/models/image.ts`, `code/src/database/controllers/image.ts`.
- `code/src/api/v2/controllers/postUploadImage.ts`, `getImages.ts`, and tests next to them.
- Requires a database migration. Deploy order: run `db:migrate` before the new code, because the new code reads the column.
- v1 routes list from file storage and are not affected.
- Clients: weavejs-frontend#266 must handle a 400 for images copied from another room (their `originalImageId` belongs to that room) and the case where the original was deleted.
- No dependency change. The Weave.js `5.15.0-SNAPSHOT.1797956319` build is only for a local end-to-end check with `npm run weave:snapshot` and is never committed.
