// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import test from "node:test";
import assert from "node:assert/strict";
import { parseLegalConfig } from "./config.ts";
import { legalSessionBefore } from "./session.ts";
import type { LegalSessionDeps } from "./session.ts";

const on = parseLegalConfig({
  LEGAL_DOCUMENTS: JSON.stringify({
    "legal-notice": [{ version: "1", material: true }],
    "privacy-policy": [{ version: "p1", material: true }],
  }),
});
const off = parseLegalConfig({ LEGAL_ACCEPTANCE_REQUIRED: "false" });

const accepted = [
  { slug: "legal-notice", version: "1" },
  { slug: "privacy-policy", version: "p1" },
];

const setup = (overrides: Partial<LegalSessionDeps> = {}) => {
  const saved: { userId: string; documents: unknown }[] = [];
  const errors: string[] = [];
  const deps: LegalSessionDeps = {
    getConfig: () => on,
    getState: async () => ({ serverContext: { legalAccepted: accepted } }),
    save: async (userId, documents) => {
      saved.push({ userId, documents });
    },
    logError: (message) => {
      errors.push(message);
    },
    ...overrides,
  };
  return { deps, saved, errors };
};

const callback = { path: "/callback/:id" };

test("callback with validated state writes one row per document and allows the session", async () => {
  const { deps, saved } = setup();
  const allowed = await legalSessionBefore({ userId: "u1" }, callback, deps);
  assert.equal(allowed, true);
  assert.deepEqual(saved, [
    {
      userId: "u1",
      documents: [
        { documentSlug: "legal-notice", documentVersion: "1" },
        { documentSlug: "privacy-policy", documentVersion: "p1" },
      ],
    },
  ]);
});

test("repeated sign-in writes again and still allows the session (the insert is idempotent)", async () => {
  const { deps, saved } = setup();
  assert.equal(
    await legalSessionBefore({ userId: "u1" }, callback, deps),
    true,
  );
  assert.equal(
    await legalSessionBefore({ userId: "u1" }, callback, deps),
    true,
  );
  assert.equal(saved.length, 2);
});

test("a write failure refuses the session", async () => {
  const { deps, errors } = setup({
    save: async () => {
      throw new Error("db down");
    },
  });
  assert.equal(
    await legalSessionBefore({ userId: "u1" }, callback, deps),
    false,
  );
  assert.equal(errors.length, 1);
});

test("missing state refuses the session and writes nothing", async () => {
  for (const state of [
    null,
    {},
    { serverContext: {} },
    { serverContext: { legalAccepted: [] } },
    { serverContext: { legalAccepted: [{ slug: 1 }] } },
  ]) {
    const { deps, saved } = setup({ getState: async () => state });
    assert.equal(
      await legalSessionBefore({ userId: "u1" }, callback, deps),
      false,
    );
    assert.equal(saved.length, 0);
  }
});

test("a session without a user id is refused", async () => {
  const { deps, saved } = setup();
  assert.equal(await legalSessionBefore({}, callback, deps), false);
  assert.equal(saved.length, 0);
});

test("other session creation paths are left alone", async () => {
  const { deps, saved } = setup();
  assert.equal(
    await legalSessionBefore(
      { userId: "u1" },
      { path: "/sign-in/social" },
      deps,
    ),
    true,
  );
  assert.equal(
    await legalSessionBefore({ userId: "u1" }, undefined, deps),
    true,
  );
  assert.equal(saved.length, 0);
});

test("nothing happens when enforcement is off", async () => {
  const { deps, saved } = setup({
    getConfig: () => off,
    getState: async () => null,
  });
  assert.equal(
    await legalSessionBefore({ userId: "u1" }, callback, deps),
    true,
  );
  assert.equal(saved.length, 0);
});
