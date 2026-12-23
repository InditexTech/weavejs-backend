// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf8");

// Splits a router source into one chunk per route registration.
const routeChunks = (source: string) =>
  source
    .split(/router\.(?:get|post|put|delete|patch)\(/)
    .slice(1)
    .map((chunk) => chunk.split(/\n {2}router\./)[0] ?? chunk);

const tokens = (chunk: string) => new Set(chunk.match(/\b\w+\b/g) ?? []);

const versioned: [string, string, number][] = [
  ["../v1/router.ts", "v1", 90],
  ["../v2/router.ts", "v2", 11],
  ["../v3/router.ts", "v3", 2],
];

for (const [path, name, minimum] of versioned) {
  test(`every ${name} route that reads the session also enforces the legal acceptance`, () => {
    const withSession = routeChunks(read(path)).filter((chunk) =>
      tokens(chunk).has("session"),
    );

    assert.ok(
      withSession.length >= minimum,
      `expected at least ${minimum} session routes in ${name}, found ${withSession.length}`,
    );
    for (const chunk of withSession) {
      const t = tokens(chunk);
      assert.ok(
        t.has("auth"),
        `route without auth in ${name}: ${chunk.slice(0, 80)}`,
      );
      assert.ok(
        !t.has("authWithoutLegal"),
        `${name} must not skip the legal check`,
      );
    }
  });
}

test("the room tools endpoint is guarded by session and the enforcing auth", () => {
  const source = read("../../mcp/index.ts");
  assert.match(source, /\[\s*internalToken,\s*session,\s*auth,?\s*\]/);
  assert.ok(!source.includes("authWithoutLegal"));
});

test("only the legal router uses the auth variant that skips the legal check", () => {
  const importers = [
    "../v1/router.ts",
    "../v2/router.ts",
    "../v3/router.ts",
    "../../mcp/index.ts",
  ].filter((path) => read(path).includes("authWithoutLegal"));
  assert.deepEqual(importers, []);

  const legal = read("./router.ts");
  // status, re-acceptance and the account deletion preview
  assert.equal(legal.match(/authWithoutLegal,/g)?.length, 3);
  assert.ok(!/\bauth,/.test(legal.replace(/authWithoutLegal,/g, "")));
});
