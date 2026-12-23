# Proposal

## Why

To remove a background, the showcase downloads the stored picture, re-encodes it as PNG base64 and uploads it again. That is slow and hits the 15 MB base64 limit, although the server already has the file.

## What Changes

- `POST /{hub}/rooms/:roomId/images/:imageId/remove-background` (v2) accepts a request without `image`. The server then uses the stored file of `imageId`, and responds 404 when the room has no such completed image.
- A request with `image` behaves as today, including its validation and 15 MB limit. Not breaking.
- The result stays an image of its own, with no `parentImageId`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `image-input-validation`: the v2 remove-background body becomes optional, and the stored image is validated when no image is sent.

## Impact

- `code/src/api/v2/controllers/postRemoveBackground.ts` and a test next to it. The job, the router and v1 are unchanged.
- Frontend follow-up (not in this change): send the real `imageId` (today all callers send a random UUID) and no `image` when the picture is an image of the current room; keep sending base64 otherwise.
- Ships in PR #232. The base64 fallback needs #231 for bodies over 1 MB.
