# Tasks

## 1. Align dependency

- [x] 1.1 Set `@types/express` to `^4.17.21` in `code/package.json`, run `npm install` in `code/`, and verify `package-lock.json` resolves `@types/express` and `@types/express-serve-static-core` to 4.x while `express` stays 4.x (`npm ls express @types/express`)
- [x] 1.2 Add a `"typecheck": "tsc --noEmit"` script to `code/package.json` and verify `npm run typecheck` runs

## 2. Fix type errors

- [x] 2.1 Run `npm run typecheck`, fix errors caused by the Express 4 typings with type-only edits in `code/src`, and verify no express-related errors remain (report any unrelated pre-existing errors without fixing them)
- [x] 2.2 Run the existing test suite (`npm test` in `code/`) and verify it passes
- [x] 2.3 Run `npm run build` in `code/` and verify it succeeds
