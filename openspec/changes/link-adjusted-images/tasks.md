# Tasks

## 1. Data model and migration

- [x] 1.1 Add migration `code/migrations/<timestamp>-feature-image-parent.cjs` adding nullable string `parentImageId` and index on (`roomId`, `parentImageId`) only if missing, with a reversible `down`; verify with `npm run db:migrate:local`, then `db:undo`, then `db:migrate:local` again, and once more on a database that already has the column
- [x] 1.2 Add `parentImageId: string | null` to `ImageAttributes` and `ImageModel`, add the column to `defineImageModel`, add `"image-adjustment"` to `ImageOperation`, and pass `parentImageId: null` in existing `createImage` callers; verify `npx tsc --noEmit` passes

## 2. Database controllers

- [x] 2.1 Add `includeVersions` (default false) to `getRoomImages` and `getTotalRoomImages` filtering `parentImageId: null` when false, and add `parentImageId` to the attributes of `getRoomImages` and `getImage`; verify with `code/src/database/controllers/image.test.ts` covering list, total and attributes

## 3. Upload

- [x] 3.1 In `postUploadImage` (v2) validate `parentImageId` (UUID, exists in the same room, empty string rejected) before persisting, resolve a version parent to its original, and store `operation` `image-adjustment` with the link; verify with new cases in `postUploadImage.test.ts`: valid parent 201 with fields stored, unknown parent 400, other-room parent 400, empty and malformed 400, parent is a version stores the root, no parent unchanged, and 400 cases persist nothing

## 4. List

- [x] 4.1 In `getImages` (v2) read `includeVersions`, apply it to items and total, and return `parentImageId`; verify with `getImages.test.ts`: default hides versions, `includeVersions=true` shows them, total matches, page is filled with originals only

## 5. Integration

- [ ] 5.1 Run `npm test`, `npm run lint` and `npx tsc --noEmit`; verify all pass
- [x] 5.2 Check the flow locally against a real database: upload an original, upload a version, list with and without `includeVersions`, delete the original, and confirm the version stays hidden; optionally use `npm run weave:snapshot` with `5.15.0-SNAPSHOT.1797956319` for an end-to-end check, then `npm run weave:snapshot:reset`, and verify `grep -c jfrog package-lock.json` prints 0 and `package.json` and the lockfile are unchanged
- [ ] 5.3 Note in the PR description that `db:migrate` must run before deploying; verify the note is present
