# Design

## Context

See proposal.md for motivation. Current state:

- `code/.npmrc` pins `registry` and `@inditextech:registry` to `https://registry.npmjs.org/`, with the Verdaccio lines commented out.
- Six `@inditextech/*` dependencies in `code/package.json`, all pinned to exact `5.9.0`. No `@inditextech/*` entries in `overrides`.
- `postinstall` runs `copy:assets` and `apply:patches`, so every install also runs them.
- Observed (npm on Node 24): the project `.npmrc` takes precedence over `NPM_CONFIG_USERCONFIG`, so a temporary userconfig alone does NOT redirect the scope. A CLI flag `--@inditextech:registry=http://localhost:4873/` does win, and leaves the default `registry` on npmjs.
- Scripts so far are inline `package.json` entries; there is no `code/scripts/` directory. The test glob is `src/**/*.test.ts`.

## Goals / Non-Goals

**Goals:**
- One command to point `@inditextech/*` at a local Verdaccio build, one to undo it, with no edit to `.npmrc`.
- Safe failure: never clobber uncommitted manifest changes; never leave a half-applied state without telling the user how to reset.

**Non-Goals:**
- Upgrading the `5.9.0` pins on `main`.
- Starting Verdaccio or publishing packages (weavejs#1334).
- Preventing commits of a snapshot lockfile (reset is the documented undo).

## Decisions

1. **Single Node script, two subcommands**: `code/scripts/weave-snapshot.mjs` with `snapshot <version>` and `reset`; `package.json` gets `weave:snapshot` and `weave:snapshot:reset`. Env-var names with `@`/`:` cannot be set from an npm script portably, and the logic (JSON rewrite, `npm ls` parsing) is too much for a one-liner. Alternative: two files; rejected, they share the guard and npm-args builder.

2. **Registry override via CLI flags, not env or userconfig**: every npm call in the script is spawned with `--@inditextech:registry=http://localhost:4873/` (observed to win over project `.npmrc`). The default `registry` is left alone, so only the scope is redirected. The script also runs `npm config get @inditextech:registry` with the same flags and aborts unless it prints `http://localhost:4873/`, and never writes `.npmrc`. Alternatives: temporary userconfig (loses to the project `.npmrc`, shown above); editing `.npmrc` (what we are replacing).

3. **Dirty guard**: `git status --porcelain -- package.json package-lock.json` from `code/`; any output aborts before any change. Also abort if Verdaccio does not answer `http://localhost:4873/-/ping`, with a hint to start it.

4. **Dependency discovery**: iterate `dependencies`, `devDependencies`, `optionalDependencies`; any name starting with `@inditextech/` is set to the exact `<version>`. `peerDependencies` are left untouched. Zero matches is an error.

5. **Version validation**: require valid semver (including prerelease/build forms) before touching files, so a bad argument fails early. The exact string Weave's `publish:verdaccio` prints is taken as-is, with no normalisation.

6. **Install**: `npm install --@inditextech:registry=... ` after writing `package.json`, with scripts enabled so `postinstall` (assets, patches) runs as in a normal install. Failure leaves files modified and prints "run `npm run weave:snapshot:reset`".

7. **Single-version check**: `npm ls <pkg> --all --json` for each `@inditextech/*` dependency; collect the distinct resolved versions across the whole tree. More than one version for any package fails the command (the issue names `weave-sdk`; `weave-types` duplicates are equally harmful). Parsed from JSON, not exit code, because `npm ls` also exits non-zero for unrelated tree problems.

8. **Reset**: `git checkout -- package.json package-lock.json`, then `npm ci` against the normal registry (no override flags). Chosen over `npm install` so the lockfile is not rewritten and `git status` stays clean. Does not use `--force` or `--ignore-scripts`, so `postinstall` re-copies assets and re-applies patches for the restored versions.

9. **Testing**: pure helpers (dependency rewrite, `npm ls` version collection, semver check) live in `code/scripts/weave-snapshot.lib.mjs` and are covered by `node --test`; the `test` script glob is extended to include `scripts/**/*.test.mjs`. Git and npm calls are not mocked; they are verified manually.

## Risks / Trade-offs

- [Snapshot `resolved` URLs (`localhost:4873`) land in `package-lock.json`] -> reset restores it; docs warn not to commit; the dirty guard makes the state visible in `git status`.
- [Pins are 4 minors behind `5.13.0`, so a snapshot built from current Weave may not compile here] -> documented as a prerequisite upgrade, outside this change.
- [Patches in `patches/` may fail on a newer Weave during `postinstall`] -> the install fails loudly; the user resets.
- [`npm ci` on reset needs the public registry to be reachable] -> acceptable; same as a normal install.
- [CLI flag precedence is observed behavior of the installed npm, not a documented guarantee] -> the post-config assertion in decision 2 aborts if it ever stops holding.
