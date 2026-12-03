# Design

## Context

See proposal.md. Runtime is Express 4 (`express` 4.22.3 locked) while `@types/express` is 5.0.6 with `@types/express-serve-static-core` 5.1.3. The build is `vite build`, which does not type-check, so type errors only surface in the editor or lint. `express-rate-limit` ^8, `helmet` and `cors` work with both Express majors.

## Goals / Non-Goals

**Goals:**
- Types match the Express 4 runtime.
- A command exists that type-checks the project.

**Non-Goals:**
- Migrating to Express 5.
- Refactoring handlers beyond what is needed to satisfy the Express 4 types.

## Decisions

- **Downgrade types to `^4.17.21` rather than upgrade `express` to 5.** Smallest change, no runtime behavior change. Express 5 alters path-to-regexp, `req.query` parsing and async error handling, which needs a separate audit. Alternative (B) deferred.
- **Add `"typecheck": "tsc --noEmit"` script.** Vite build skips type-checking, so without it the first run of the downgrade cannot be verified and the mismatch can recur. Alternative: rely on eslint/IDE only; rejected as unreliable.
- **Let the lockfile pull the matching `@types/express-serve-static-core` 4.x** via the new `@types/express` rather than pinning it directly.

## Risks / Trade-offs

- [Express 4 typings flag code previously accepted under 5 typings, e.g. `req.params` typing, `RequestHandler` return types] → fix the specific call sites with minimal type-only edits; do not change runtime logic.
- [Pre-existing unrelated type errors surface once `tsc` runs] → fix only errors tied to the express typings; report the rest rather than expanding scope.
