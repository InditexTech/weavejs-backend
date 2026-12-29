<!--
SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)

SPDX-License-Identifier: Apache-2.0
-->

# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- `GET /api/legal/acceptance/status` and `POST /api/legal/acceptance` to read and record acceptance of the current legal documents for the signed-in user.

### Changed

- **BREAKING**: Acceptance of the Terms and Privacy Policy is now recorded per user and document version at social sign-in, in the new `weavejs_legal_acceptance` table, and enforced on session-protected routes (`403` with code `LEGAL_REACCEPTANCE_REQUIRED` while a material version is pending). `POST /api/auth/sign-in/social` is rejected with `400` unless `additionalData.accepted` lists the current version of each document, and identity-token sign-in is rejected. Configure `LEGAL_DOCUMENTS` and, while rolling out, `LEGAL_ACCEPTANCE_REQUIRED=false` until the frontend sends the acceptance and handles the new error code. The API refuses to start with enforcement on and `features.threads` off. Existing users must re-accept on their first request once enforcement is on.
- **BREAKING**: The room-level personal data notice acceptance is removed. `POST /rooms` and `PUT /rooms/access-link/:accessId` ignore `acceptedPersonalDataNotice` and `noticeVersion`, `NOTICE_ACCEPTANCE_REQUIRED` and `NOTICE_VERSIONS_ACCEPTED` are no longer read, and a new migration drops `weavejs_notice_acceptance` (its rows are not carried over: **back the table up before running the migration**). Room creation and joining now write their rows in a real database transaction.
- Image operations (negate, grayscale, flip, remove background, upload) now validate the image before creating a job and return `400` for undecodable or empty images, instead of risking a process crash. `POST /api/v2/.../remove-background` now validates its request body.
- `POST`, `PUT`, `PATCH` and `DELETE` requests under `/api/v1`, `/api/v2` and `/api/v3` are rejected with `403` when their `Origin` (or `Referer`) is not in `CORS_ALLOWED_ORIGINS` (defaults to `BETTER_AUTH_URL`). Requests without `Origin`/`Referer` are unaffected. **Make sure `CORS_ALLOWED_ORIGINS` lists every browser origin that calls the API before deploying.**
- `unhandledRejection` is now logged and ignored; `uncaughtException` is logged and exits the process with code 1 (run under a supervisor that restarts it).
- `POST /rooms/:roomId/pages` now generates the `pageId` on the server and ignores any `pageId` in the request body. Clients must use the `pageId` returned in the response. **Release the frontend change (use the response `pageId`) before, or together with, this backend change.**
- Page-scoped routes (`connect`, room state, threads, thread answers) now use a `:pageId` path parameter with unchanged URLs, and deny archived pages.

### Fixed

- The `20260519142300-feature-image-templates` migration now skips columns that already exist, so `db:migrate` no longer fails on databases where `weavejs_template.kind` or `imageSlots` were added without the migration being recorded.

### Removed

- **BREAKING**: `GET /{hub}/rooms/:roomId/simulate-ws-error` (state-changing debug route).
- **BREAKING**: `GET /{hub}/rooms` (unscoped storage container listing).
- **BREAKING**: `POST /api/v1/.../rooms/:roomId/images/:imageId/negate`, `.../flip/:orientation` and `.../grayscale`; the showcase does these operations in the browser. Existing images keep their stored `operation` values.

[Unreleased]: https://github.com/InditexTech/weavejs/compare/HEAD
