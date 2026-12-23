# Tasks

## 1. Remove background by image id

- [x] 1.1 In `code/src/api/v2/controllers/postRemoveBackground.ts`, use the stored image when the body has no `image` (404 for unknown, not completed or missing file; 400 for undecodable), and keep the current path otherwise; verify with `postRemoveBackground.test.ts` covering each spec scenario and that no job starts on errors
- [x] 1.2 Run `npm test` and `npm run lint`; verify both pass
- [x] 1.3 Against a local server, call the endpoint with no body for a stored image and verify the job completes with a new image; then add this behaviour to the description of PR #232
