# Proposal

## Why

The showcase now negates, flips and grayscales images in the browser (InditexTech/weavejs-frontend#266), so the server operations are unused code.

## What Changes

- **BREAKING**: remove `POST .../rooms/:roomId/images/:imageId/negate`, `.../flip/:orientation` and `.../grayscale` (v1), with their controllers and jobs.
- Keep the `negate-image`, `flip-image` and `grayscale-image` operation values: existing records use them.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `image-input-validation`: negate, grayscale and flip no longer exist.

## Impact

- `code/src/api/v1/`, `code/src/workloads/`.
- **Do not merge until weavejs-frontend#266 is live**: the frontend on `main` still calls the three routes. Other users of the v1 API were not checked.
