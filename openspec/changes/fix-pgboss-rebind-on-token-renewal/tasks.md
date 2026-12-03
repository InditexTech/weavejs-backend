# Tasks

## 1. Database credentials for pg-boss

- [ ] 1.1 Add a token provider with caching that refreshes within the existing 5 minute threshold, and verify a unit test shows it returns the cached token while valid and fetches a new one after expiry or on provider failure propagates the error
- [ ] 1.2 Build pg-boss in the `properties` branch with an async `password` function when cloud credentials are enabled, and verify a test shows the function is called per connection and returns a fresh token
- [ ] 1.3 Remove `tokenRenewalInterval`, `standbyBoss`, `CLOSE_STANDBY_BOSS_DELAY` and the `initialize=false` branches from `workloads.ts`, and verify `npm run build` (typecheck) and the existing workloads tests pass
- [ ] 1.4 Add a test (stubbed token provider, expired first token) showing that enqueueing and worker processing still work after expiry, and verify it passes

## 2. Retention workflow diagnostics

- [ ] 2.1 Update `.github/scripts/room-retention-run.sh` to print the response body message for unexpected start and read statuses, and verify against a local fake server that a 500 with a message and a 500 with an empty body both print the status and message without the token
- [ ] 2.2 Add the script test (for example under `code/src/` or `.github/scripts/`) covering the scenarios in `specs/room-retention-workflow/spec.md`, and verify it passes in CI

## 3. Verification

- [x] 3.1 Run `openspec validate fix-pgboss-rebind-on-token-renewal --strict` and verify it passes
- [ ] 3.2 Before merging, check the backend log for `Error starting a room retention run` and verify the logged error matches the stale or unauthenticated pg-boss diagnosis; if not, revisit the design
- [ ] 3.3 After deploying, trigger the workflow manually and verify a retention run completes, then verify another run after a full token lifetime
