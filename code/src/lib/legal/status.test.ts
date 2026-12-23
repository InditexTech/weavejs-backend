// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import test from "node:test";
import assert from "node:assert/strict";
import { parseLegalConfig } from "./config.ts";
import { computeLegalStatus } from "./status.ts";

const config = (
  notice: unknown[],
  privacy: unknown[] = [{ version: "p1", material: true }],
) =>
  parseLegalConfig({
    LEGAL_DOCUMENTS: JSON.stringify({
      "legal-notice": notice,
      "privacy-policy": privacy,
    }),
  });

const both = (notice: string, privacy = "p1") => [
  { slug: "legal-notice", version: notice },
  { slug: "privacy-policy", version: privacy },
];

test("up to date when the latest versions are accepted", () => {
  const c = config([{ version: "1", material: true }]);
  assert.deepEqual(computeLegalStatus(c, both("1")), {
    upToDate: true,
    pending: [],
  });
});

test("a user with no records has both slugs pending at their latest versions", () => {
  const c = config([
    { version: "1", material: true },
    { version: "2", material: false },
  ]);
  assert.deepEqual(computeLegalStatus(c, []), {
    upToDate: false,
    pending: [
      { slug: "legal-notice", version: "2" },
      { slug: "privacy-policy", version: "p1" },
    ],
  });
});

test("a newer material version makes the slug pending with the latest version", () => {
  const c = config([
    { version: "1", material: true },
    { version: "2", material: true },
  ]);
  assert.deepEqual(computeLegalStatus(c, both("1")), {
    upToDate: false,
    pending: [{ slug: "legal-notice", version: "2" }],
  });
});

test("a newer non-material version does not make the slug pending", () => {
  const c = config([
    { version: "1", material: true },
    { version: "2", material: false },
  ]);
  assert.equal(computeLegalStatus(c, both("1")).upToDate, true);
});

test("a non-material version after an accepted material one stays up to date", () => {
  const c = config([
    { version: "1", material: false },
    { version: "2", material: true },
    { version: "3", material: false },
  ]);
  assert.equal(computeLegalStatus(c, both("2")).upToDate, true);
});

test("accepting a later version satisfies an earlier material version", () => {
  const c = config([
    { version: "1", material: true },
    { version: "2", material: false },
  ]);
  assert.equal(computeLegalStatus(c, both("2")).upToDate, true);
});

test("the newest accepted version counts, not the last one listed", () => {
  const c = config([
    { version: "1", material: true },
    { version: "2", material: true },
  ]);
  const accepted = [
    { slug: "legal-notice", version: "2" },
    { slug: "legal-notice", version: "1" },
    { slug: "privacy-policy", version: "p1" },
  ];
  assert.equal(computeLegalStatus(c, accepted).upToDate, true);
});

test("accepted versions that are no longer configured count as older", () => {
  const c = config([{ version: "2", material: true }]);
  assert.deepEqual(computeLegalStatus(c, both("0-removed")), {
    upToDate: false,
    pending: [{ slug: "legal-notice", version: "2" }],
  });
});

test("slugs are evaluated independently", () => {
  const c = config([{ version: "1", material: true }]);
  const accepted = [{ slug: "legal-notice", version: "1" }];
  assert.deepEqual(computeLegalStatus(c, accepted).pending, [
    { slug: "privacy-policy", version: "p1" },
  ]);
});

test("records for unknown slugs are ignored", () => {
  const c = config([{ version: "1", material: true }]);
  const accepted = [...both("1"), { slug: "cookies", version: "1" }];
  assert.equal(computeLegalStatus(c, accepted).upToDate, true);
});
