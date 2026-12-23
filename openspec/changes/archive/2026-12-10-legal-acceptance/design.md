# Design

## Context

See proposal.md for motivation. Current state that shapes the approach:

- Auth is better-auth 1.7.7 (`code/src/lib/auth.ts`), mounted at `/api/auth/*` in `app.ts` before the `/api/v1|v2|v3` routers. It has no `hooks.before`/`hooks.after` yet, only `databaseHooks.session.create.before`, which nulls IP and user agent. Auth tables are in schema `auth`, accessed through a Kysely pool.
- Verified in `node_modules/better-auth/dist`:
  - `additionalData` from `/sign-in/social` is client-supplied. `addOAuthServerContext()` called from a `before` hook stores server-trusted values in the signed OAuth state, readable at the callback as `getOAuthState().serverContext`.
  - The callback creates user, account and then the session. A `session.create.before` hook that returns `false` makes the callback redirect to the error URL with `unable to create session`.
  - `hooks.after` runs after the session cookie is set, so it cannot guarantee "no session".
  - `/sign-in/social` with an `idToken` body creates a session directly, with no redirect and no state.
  - Email sign-in and sign-up are disabled by config.
- No global middleware: every route lists `cors, session, auth` inline (v1 ~93 routes, v2 11, v3 2, MCP rooms). `auth.ts` is the single place that means "signed-in user required"; it skips internal requests.
- Application tables use Sequelize (`weavejs_` prefix, `STRING` ids, camelCase columns, no foreign keys to users). Sequelize is only initialised when `features.threads` is on (default off); `setupAuth()` runs before `setupDatabase()`, but hooks run at request time.
- The public path is `/weavebff/api/...`: the gateway strips `/weavebff`, so `/api/legal` sits next to `/api/auth`. The origin guard is only mounted on `/api/v1|v2|v3`.
- `weavejs_notice_acceptance` (#200) is live in every environment and referenced by `RETAINED_ROOM_TABLES` in room retention.

## Goals / Non-Goals

**Goals:**
- Evidence of per-user, per-document-version acceptance that cannot be forged by the client except for what the user actually confirmed in the UI.
- Enforcement in one place for all session-protected routes.
- Backend can ship before the frontend and be switched on later.

**Non-Goals:**
- Closing open sockets or MCP sessions when a document becomes pending.
- A read or export endpoint for the records, retention policy for them, or a `roomId` column.
- Fetching document versions from the frontend at runtime, or a database-backed document registry.
- Caching the status check (one indexed lookup per request, in the same order as the existing `getSession` DB hit; add a cache only if measured).

## Decisions

**D1. Documents come from config, not from the frontend or the DB.** `LEGAL_DOCUMENTS` is JSON: `{ "legal-notice": [{ "version": "1.0", "material": true }, ...], "privacy-policy": [...] }`, oldest first. Order gives "newer" without parsing version strings. Validated at startup by a pure function (`parseLegalConfig(env)`), in the style of the removed `config/notice.ts`. Alternatives: fetch from the frontend (runtime coupling, untrusted for enforcement), static JSON in the repo (needs a deploy per change but is not better than env), DB table (needs an admin path). Trade-off: two sources of truth (frontend front matter and backend env) that can drift; mitigated by a release checklist step, and a CI comparison can be added later.

**D2. Pending rule.** For a slug, find the latest version with `material: true`. The slug is pending for a user when the newest version they accepted (by configured order) is older than that version, or they have none. The version reported is the latest version of the slug. Sign-in always requires the latest version of each slug, even if non-material, so a fresh acceptance is never for a stale document. Versions a user accepted that are no longer in config are treated as older than everything configured.

**D3. Validate once at sign-in start, trust the result afterwards.** A `hooks.before` matching `/sign-in/social` validates `additionalData.accepted`, rejects `idToken`, and calls `addOAuthServerContext({ legalAccepted })` with the normalised list. At the callback only `getOAuthState().serverContext.legalAccepted` is read; top-level `additionalData` keys are never used. Alternative: re-validate client data at the callback (works but trusts client-controlled state).

**D4. Write evidence in `databaseHooks.session.create.before`, not `hooks.after`.** The hook runs only for sessions created by the OAuth callback path (it checks the endpoint path from the hook context). It reads the trusted context, inserts all rows in one Sequelize transaction with `ON CONFLICT DO NOTHING` on `(userId, documentSlug, documentVersion)`, and returns `false` when the context is missing or the insert fails. The existing IP/user agent nulling stays in the same hook; the legal logic lives in its own module and is composed in. Trade-off: for a brand-new user the user and account rows already exist when a rejection happens at this stage. This is only reachable with a forged or expired state, since the `before` hook already rejects bad requests. Alternative `hooks.after`: the session and cookie already exist, so "no session on failure" cannot be guaranteed.

**D5. Table.** Migration creates `weavejs_legal_acceptance`: `id` STRING pk, `userId` STRING, `documentSlug`, `documentVersion`, `action` (`accept`|`reaccept`), `acceptedAt` default NOW, `createdAt`, `updatedAt`; unique `(userId, documentSlug, documentVersion)`; index on `userId`. No foreign key (consistent with #200, and the evidence survives account deletion without `SET NULL` or a pseudonym). No `source` column: it would be client-declared in an evidence table, and nothing needs it. `action` is set by the server.

**D6. Enforcement in `auth`, with an opt-out variant.** The check is added to the `auth` middleware after the existing 401 and internal-request short-circuit, so the ~106 call sites need no edits. The two legal endpoints use a new `authWithoutLegal` exported from the same module. Status is computed by one function shared with the status endpoint. The 403 body is `{ code: "LEGAL_REACCEPTANCE_REQUIRED", error: "...", pending: [...] }`. Alternative: a separate middleware added after `auth` on every route (100+ edits and easy to forget on new routes).

**D7. Endpoints in a new router at `/api/legal`.** Mounted in `app.ts` next to `/api/auth/*`, with `getCorsMiddleware("/api/legal")`, the body parser, the origin guard (applied to this base path), `session` and `authWithoutLegal`. The origin guard today is mounted only on the versioned APIs; without it `POST /api/legal/acceptance` would be a cookie-authenticated mutating route outside the CSRF-style protection of `mutating-request-origin`.

**D8. Startup rules.** `getLegalConfig()` is called in `setupApp()` (API process only, like the removed notice check). When enforcement is on it fails if the config is invalid or `features.threads` is off. Enforcement defaults on, mirroring #200, so a missing control is noisy. Environments that cannot enable threads set `LEGAL_ACCEPTANCE_REQUIRED=false`. When off, hooks pass through and the middleware does nothing.

**D9. Remove #200 completely.** Delete the config, model, controller, request validation and tests; `postRoom` and `putRoomAccess` no longer read the acknowledgement fields (body parsing ignores extra fields). A new migration drops `weavejs_notice_acceptance` (down recreates the empty table). The #200 migration stays in history. `RETAINED_ROOM_TABLES` becomes an empty set and the guard mechanism and its checks stay; tests that used the notice table as fixture switch to a throwaway table created in the test.

## Risks / Trade-offs

- [Dropping `weavejs_notice_acceptance` destroys acceptance evidence] → Export or back up the table in every environment before the migration runs; documented as a rollout step and in the spec delta. The `down` migration cannot restore rows.
- [Every existing user gets 403 on first request once enforcement is on] → Default on is deliberate; the frontend re-accept flow must be live first. `LEGAL_ACCEPTANCE_REQUIRED=false` lets the backend deploy earlier.
- [Environments with `features.threads` off stop booting] → Check each environment's config before rollout; set the flag off or enable threads.
- [Config drift between frontend front matter and `LEGAL_DOCUMENTS`] → Release checklist; optional CI check later.
- [`idToken` sign-in is rejected] → No current client uses it (frontend uses redirect social sign-in); revisit only if a native flow appears.
- [Open sockets and MCP sessions are not closed when a document becomes pending] → Accepted: the next HTTP request is blocked and reconnecting calls `connect`, which goes through `auth`.
- [Status check adds one query per protected request] → Same order as the existing `getSession` query; measure before adding a cache.
- [New user row remains after a rejected callback] → Only reachable with forged or expired state; no session and no evidence row exist.
- [Ordering with other changes] → `room-retention` edits the same table list (merge it first or resolve in `tables.ts`); `align-express-types` may need a small type fix for the `Request.session` declaration.

## Migration Plan

1. Back up `weavejs_notice_acceptance` in each environment.
2. Deploy the backend with `LEGAL_DOCUMENTS` set and `LEGAL_ACCEPTANCE_REQUIRED=false` (or `features.threads` on). Run migrations: create `weavejs_legal_acceptance`, drop `weavejs_notice_acceptance`. Older frontends still work: extra room fields are ignored.
3. Deploy the frontend with the sign-in checkbox and the re-accept flow (handle `403 LEGAL_REACCEPTANCE_REQUIRED` and the sign-in error codes).
4. Switch enforcement on (remove the flag or set it true).
5. Rollback: set `LEGAL_ACCEPTANCE_REQUIRED=false` to disable enforcement immediately. Dropped notice data is not recoverable except from the backup.

## Open Questions

- Retention period for the records and who may read them (DPO/admin, per-user export for data requests); needs Legal. The schema supports any answer.
- Which versions are material; Legal sets `material` per version in `LEGAL_DOCUMENTS`.
- Whether the old per-room evidence must be kept elsewhere before the drop; decided here as backup-only.
