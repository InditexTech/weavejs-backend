// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AbortRun } from "../room-retention/errors.ts";
import { loadEnvironment, parseOptions, UsageError } from "./environment.ts";

test("--env is required", () => {
  assert.throws(() => parseOptions([]), UsageError);
  assert.throws(() => parseOptions(["--execute"]), /--env is required/);
});

test("unknown environment is rejected", () => {
  assert.throws(() => parseOptions(["--env", "staging"]), UsageError);
  assert.throws(() => parseOptions(["--env=production"]), UsageError);
});

test("unknown arguments are rejected", () => {
  assert.throws(() => parseOptions(["--env", "dev", "--wat"]), UsageError);
});

test("dry run is the default", () => {
  assert.deepEqual(parseOptions(["--env", "dev"]), {
    env: "dev",
    execute: false,
    blobs: false,
    force: false,
    allowUnlisted: false,
  });
});

test("flags are parsed", () => {
  assert.deepEqual(
    parseOptions([
      "--env=local",
      "--execute",
      "--blobs",
      "--force",
      "--allow-unlisted",
    ]),
    {
      env: "local",
      execute: true,
      blobs: true,
      force: true,
      allowUnlisted: true,
    },
  );
});

const withDir = (files: Record<string, string>, run: (dir: string) => void) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wipe-env-"));
  try {
    for (const [name, content] of Object.entries(files)) {
      fs.writeFileSync(path.join(dir, name), content);
    }
    run(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

test("loads the mapped file and ignores the shell values", () => {
  withDir({ ".env.dev": "DATABASE_HOST=from-file\n" }, (dir) => {
    const env = loadEnvironment("dev", { DATABASE_HOST: "from-shell" }, dir);
    assert.equal(env.DATABASE_HOST, "from-file");
    assert.equal(env.DATABASE_NAME, undefined);
  });
});

test("ENV_FILE for another environment aborts", () => {
  withDir({ ".env.dev": "A=1\n", ".env.pro": "A=2\n" }, (dir) => {
    assert.throws(
      () => loadEnvironment("dev", { ENV_FILE: ".env.pro" }, dir),
      AbortRun,
    );
  });
});

test("ENV_FILE for the same environment is accepted", () => {
  withDir({ ".env.dev": "A=1\n" }, (dir) => {
    assert.equal(loadEnvironment("dev", { ENV_FILE: ".env.dev" }, dir).A, "1");
  });
});

test("missing environment file aborts", () => {
  withDir({}, (dir) => {
    assert.throws(() => loadEnvironment("pro", {}, dir), /does not exist/);
  });
});
