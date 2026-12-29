# Tasks

All `npm` commands run in `code/` and pass `--registry=https://registry.npmjs.org/`.

## 1. Setup

- [x] 1.1 Create a branch from the latest `origin/main` and verify `git log HEAD..origin/main` is empty
- [x] 1.2 Record the current results of `npm ci`, `lint`, `typecheck`, `test`, `build` and `check:text`, and verify any existing failure is noted so it is not blamed on this change

## 2. Remove unused dependencies

- [x] 2.1 Uninstall `axios` and `jsdom` and verify `npm ls axios jsdom parse5` lists none of them
- [x] 2.2 Verify `build` and `check:text` pass without them

## 3. Upgrade vulnerable dependencies

- [x] 3.1 Set `vite` to `^8.3.7` and the `hono` override to `^4.13.26`, and verify with `npm ls vite hono` that every copy is at or above those versions
- [x] 3.2 Update `probe-image-size` in the lockfile and verify `npm ls probe-image-size` shows 7.5.0 or later, with no new entry in `package.json`
- [x] 3.3 Set `better-auth`, `@better-auth/kysely-adapter` and the `@better-auth/core` override to `1.7.16`, and verify `npm ls better-auth @better-auth/core @better-auth/kysely-adapter` shows only 1.7.16 with no peer errors
- [x] 3.4 Compare the auth table and field definitions of `better-auth` 1.7.7 and 1.7.16 and verify no database migration is needed
- [x] 3.5 Run the auth, legal, account deletion and PII tests, including the integration ones against a local database, and verify they pass and none is silently skipped

## 4. Dismiss the cron-parser alert

- [x] 4.1 Confirm the application code has no `pg-boss` `schedule()` call, then dismiss alert #313 with reason `not_used` and a comment saying why and when to revisit it, and verify the alert state is `dismissed`

## 5. Integration checks

- [x] 5.1 On a clean `npm ci`, verify `lint`, `typecheck`, `test`, `build` and `check:text` pass, or match the results from 1.2
- [x] 5.2 Verify `grep -c jfrog package-lock.json` prints 0 and the lockfile diff only contains changes explained by tasks 2 and 3
- [x] 5.3 Build the Docker image (`npm run docker:build`) and verify it succeeds
