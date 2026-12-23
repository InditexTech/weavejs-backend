# Tasks

## 1. Remove server image transforms

- [ ] 1.1 Remove the negate, flip and grayscale routes from `code/src/api/v1/router.ts`, their controllers, `createImageJobController.ts` and `imageControllers.test.ts`; verify `npm run lint` passes and the three routes return 404
- [x] 1.2 Remove `code/src/workloads/jobs/{negate,flip,grayscale}-image/`, their entries in `workloads.ts` and `constants.ts`, and their cases in `onNew.test.ts`; keep `image-job-records.ts`, `images/http.ts` and the `ImageOperation` values; verify `npm test` passes and `npx tsc --noEmit` reports no new errors
- [ ] 1.3 Start the server and verify it boots and remove-background still completes
- [x] 1.4 Open the PR marked breaking, stating it waits for weavejs-frontend#266 to be live
