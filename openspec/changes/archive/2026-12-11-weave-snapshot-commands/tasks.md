# Tasks

## 1. Pure helpers and tests

- [x] 1.1 Create `code/scripts/weave-snapshot.lib.mjs` with: semver validation, `@inditextech/*` dependency rewrite across `dependencies`/`devDependencies`/`optionalDependencies` (error on zero matches, `peerDependencies` untouched), and a collector of distinct resolved versions per package from `npm ls --json` output
- [x] 1.2 Add `code/scripts/weave-snapshot.lib.test.mjs` covering valid/invalid versions, rewrite incl. no-match error, and single vs duplicate versions in nested `npm ls` JSON; verify with `node --test scripts/weave-snapshot.lib.test.mjs`
- [x] 1.3 Extend the `test` script glob in `code/package.json` to include `scripts/**/*.test.mjs`; verify `npm test` runs the new tests alongside the existing ones

## 2. Snapshot command

- [x] 2.1 Create `code/scripts/weave-snapshot.mjs` `snapshot <version>`: validate version, ping `http://localhost:4873/-/ping` (hint to start Verdaccio on failure), abort if `git status --porcelain -- package.json package-lock.json` is non-empty; verify each failure path exits non-zero without modifying files
- [x] 2.2 Rewrite `package.json`, assert `npm config get @inditextech:registry --@inditextech:registry=http://localhost:4873/` prints the Verdaccio URL, run `npm install` with that flag only (default registry and `.npmrc` untouched), then run the single-version check for every `@inditextech/*` dependency; verify on failure the script prints the reset hint
- [x] 2.3 Add `weave:snapshot` to `code/package.json` scripts; verify `npm run weave:snapshot -- <version>` against a local Verdaccio with a published snapshot installs it, `npm ls @inditextech/weave-sdk` shows one version, and `git diff --stat code/.npmrc` is empty

## 3. Reset command

- [x] 3.1 Implement `reset`: `git checkout -- package.json package-lock.json`, then `npm ci` with no registry override; add `weave:snapshot:reset` to `code/package.json`; verify after snapshot + reset `git status` shows no changes to either file and `grep -c localhost:4873 package-lock.json` prints `0`

## 4. Documentation and final checks

- [x] 4.1 Document both commands in `CONTRIBUTING.md` (prerequisite local Verdaccio and snapshot version from `publish:verdaccio`, usage, reset, warning not to commit a snapshot lockfile, note on the `5.9.0` pins); verify commands in the doc match the `package.json` script names
- [x] 4.2 Run `npm run lint`, `npm run typecheck` and `npm test` from `code/`; verify all pass, and `grep -c jfrog code/package-lock.json` prints `0`
