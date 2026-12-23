#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  collectVersions,
  isValidVersion,
  rewriteScopedDependencies,
} from "./weave-snapshot.lib.mjs";

const VERDACCIO_URL = "http://localhost:4873/";
const SCOPE_REGISTRY_FLAG = `--@inditextech:registry=${VERDACCIO_URL}`;
const MANIFESTS = ["package.json", "package-lock.json"];
const CODE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const fail = (message) => {
  console.error(`weave-snapshot: ${message}`);
  process.exit(1);
};

const run = (command, args, { capture = false } = {}) =>
  spawnSync(command, args, {
    cwd: CODE_DIR,
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
  });

const assertManifestsClean = () => {
  const result = run("git", ["status", "--porcelain", "--", ...MANIFESTS], {
    capture: true,
  });
  if (result.status !== 0) fail("could not read git status");
  if (result.stdout.trim() !== "") {
    fail(
      `${MANIFESTS.join(" and ")} have uncommitted changes. Commit or stash them first.`,
    );
  }
};

const assertVerdaccioUp = async () => {
  try {
    const response = await fetch(`${VERDACCIO_URL}-/ping`);
    if (response.ok) return;
  } catch {
    // handled below
  }
  fail(
    `Verdaccio does not answer at ${VERDACCIO_URL}-/ping. Start it (for example: docker start verdaccio).`,
  );
};

const assertScopeRegistry = () => {
  const result = run(
    "npm",
    ["config", "get", "@inditextech:registry", SCOPE_REGISTRY_FLAG],
    { capture: true },
  );
  if (result.stdout.trim() !== VERDACCIO_URL) {
    fail(
      `@inditextech:registry resolves to "${result.stdout.trim()}", expected ${VERDACCIO_URL}. Aborting.`,
    );
  }
};

const checkSingleVersions = (names) => {
  const problems = [];
  for (const name of names) {
    const result = run("npm", ["ls", name, "--all", "--json"], {
      capture: true,
    });
    let tree;
    try {
      tree = JSON.parse(result.stdout);
    } catch {
      fail(`could not parse "npm ls ${name} --json" output`);
    }
    const versions = collectVersions(tree, name);
    if (versions.length !== 1) {
      problems.push(`${name}: ${versions.join(", ") || "not installed"}`);
    } else {
      console.log(`${name}@${versions[0]}`);
    }
  }
  if (problems.length > 0) {
    fail(
      `expected exactly one version per package:\n  ${problems.join("\n  ")}`,
    );
  }
};

const snapshot = async (version) => {
  if (!isValidVersion(version)) {
    fail(`"${version ?? ""}" is not a valid semver version`);
  }
  assertManifestsClean();
  await assertVerdaccioUp();
  assertScopeRegistry();

  const manifestPath = resolve(CODE_DIR, "package.json");
  const { pkg, names } = rewriteScopedDependencies(
    JSON.parse(readFileSync(manifestPath, "utf8")),
    version,
  );
  writeFileSync(manifestPath, `${JSON.stringify(pkg, null, 2)}\n`);

  const install = run("npm", ["install", SCOPE_REGISTRY_FLAG]);
  if (install.status !== 0) {
    fail('npm install failed. Run "npm run weave:snapshot:reset" to undo.');
  }

  checkSingleVersions(names);
  console.log(
    `Using @inditextech/* ${version} from ${VERDACCIO_URL}. Undo with "npm run weave:snapshot:reset".`,
  );
};

const reset = () => {
  const checkout = run("git", ["checkout", "--", ...MANIFESTS]);
  if (checkout.status !== 0) fail("could not restore package manifests");
  const install = run("npm", ["ci"]);
  if (install.status !== 0) fail("npm ci failed");
};

const [command, version] = process.argv.slice(2);

if (command === "snapshot") {
  await snapshot(version);
} else if (command === "reset") {
  reset();
} else {
  fail("usage: weave-snapshot.mjs snapshot <version> | reset");
}
