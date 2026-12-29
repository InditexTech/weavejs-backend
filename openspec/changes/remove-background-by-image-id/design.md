# Design

## Context

v2 `postRemoveBackground` validates `req.body.image` and starts `RemoveImageBackgroundJob` with the base64 data. The job writes it to an extensionless temp file; `@imgly/background-removal-node` treats that as `application/octet-stream` and decodes it with sharp, so PNG, JPEG and WebP all work. Images are stored at `roomId/imageId`.

## Goals / Non-Goals

**Goals:** no re-upload of a picture the server already has; existing clients keep working.

**Non-Goals:** removing base64 from the job payload, changing v1, linking the result to its source, the frontend change.

## Decisions

**The controller reads the stored file.** When `req.body.image` is undefined, it gets the record with `getImage`, checks `status` is `completed` and the file exists, reads it with `ImagesPersistenceHandler.fetch`, validates the bytes with `validateImageBufferOrThrow`, and passes `{ dataBase64, contentType: mimeType }` to the unchanged job. Alternative: the job downloads the file, which keeps base64 out of the queue table but changes the job, its types and `createImageJobRecords`. The queue already holds this data today, so the smaller change wins.

**Only an absent `image` means "use the stored file".** `image: null` or a malformed object is still validated and rejected with 400.

## Risks / Trade-offs

- [Large stored files make large queue rows] → Same as today's uploads; revisit with a job-side read if it matters.
- [Image deleted after the check] → The data is already read, so the job still finishes.
