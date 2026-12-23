// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import test from "node:test";
import assert from "node:assert/strict";
import { parseLegalConfig } from "./config.ts";
import { legalSignInBefore } from "./sign-in.ts";
import type { LegalSignInContext } from "./sign-in.ts";

const config = parseLegalConfig({
  LEGAL_DOCUMENTS: JSON.stringify({
    "legal-notice": [
      { version: "1", material: true },
      { version: "2", material: false },
    ],
    "privacy-policy": [{ version: "p1", material: true }],
  }),
});

const off = parseLegalConfig({ LEGAL_ACCEPTANCE_REQUIRED: "false" });

const run = async (
  ctx: LegalSignInContext,
  cfg = config,
): Promise<{ context: Record<string, unknown>[]; error: unknown }> => {
  const context: Record<string, unknown>[] = [];
  let error: unknown = null;
  try {
    await legalSignInBefore(ctx, {
      getConfig: () => cfg,
      addServerContext: async (values) => {
        context.push(values);
      },
    });
  } catch (e) {
    error = e;
  }
  return { context, error };
};

const social = (accepted: unknown, extra: Record<string, unknown> = {}) => ({
  path: "/sign-in/social",
  body: { additionalData: { accepted }, ...extra },
});

const both = [
  { slug: "legal-notice", version: "2" },
  { slug: "privacy-policy", version: "p1" },
];

const expectBadRequest = (error: unknown, code: string, message?: RegExp) => {
  const e = error as {
    statusCode?: number;
    status?: string;
    body?: { code?: string; message?: string };
  };
  assert.ok(e, "expected the hook to throw");
  assert.equal(e.statusCode, 400);
  assert.equal(e.body?.code, code);
  if (message) assert.match(e.body?.message ?? "", message);
};

test("current versions of both documents are accepted and stored as trusted context", async () => {
  const { context, error } = await run(social(both));
  assert.equal(error, null);
  assert.deepEqual(context, [{ legalAccepted: both }]);
});

test("extra client keys never reach the trusted context", async () => {
  const { context } = await run(
    social([
      { slug: "legal-notice", version: "2", extra: "x" },
      { slug: "privacy-policy", version: "p1" },
    ]),
  );
  assert.deepEqual(context, [{ legalAccepted: both }]);
});

test("missing acceptance is rejected and no context is stored", async () => {
  const { context, error } = await run({
    path: "/sign-in/social",
    body: { additionalData: {} },
  });
  expectBadRequest(error, "LEGAL_ACCEPTANCE_MISSING", /must be accepted/);
  assert.deepEqual(context, []);
});

test("no additionalData at all is rejected", async () => {
  const { error } = await run({ path: "/sign-in/social", body: {} });
  expectBadRequest(error, "LEGAL_ACCEPTANCE_MISSING");
});

test("only one of the two documents is rejected", async () => {
  const { context, error } = await run(social([both[0]]));
  expectBadRequest(error, "LEGAL_ACCEPTANCE_MISSING", /privacy-policy/);
  assert.deepEqual(context, []);
});

test("an unknown slug is rejected", async () => {
  const { error } = await run(
    social([...both, { slug: "cookies", version: "1" }]),
  );
  expectBadRequest(error, "LEGAL_DOCUMENT_UNKNOWN", /cookies/);
});

test("an outdated version is rejected, even a material one", async () => {
  const { error } = await run(
    social([{ slug: "legal-notice", version: "1" }, both[1]]),
  );
  expectBadRequest(error, "LEGAL_VERSION_NOT_CURRENT", /not the current/);
});

test("an unknown version is rejected", async () => {
  const { error } = await run(
    social([{ slug: "legal-notice", version: "9" }, both[1]]),
  );
  expectBadRequest(error, "LEGAL_VERSION_NOT_CURRENT");
});

test("a malformed list is rejected", async () => {
  for (const accepted of [
    "yes",
    { slug: "legal-notice" },
    [null],
    [{ slug: 1, version: "1" }],
  ]) {
    const { error } = await run(social(accepted));
    expectBadRequest(error, "LEGAL_ACCEPTANCE_INVALID");
  }
});

test("a duplicated slug is rejected", async () => {
  const { error } = await run(social([both[0], both[0], both[1]]));
  expectBadRequest(error, "LEGAL_ACCEPTANCE_INVALID", /more than once/);
});

test("an identity token is rejected with or without the acceptance", async () => {
  for (const accepted of [both, undefined]) {
    const { context, error } = await run(
      social(accepted, { idToken: { token: "t" } }),
    );
    expectBadRequest(error, "LEGAL_ID_TOKEN_NOT_SUPPORTED");
    assert.deepEqual(context, []);
  }
});

test("other paths are not touched", async () => {
  const { context, error } = await run({ path: "/sign-out", body: {} });
  assert.equal(error, null);
  assert.deepEqual(context, []);
});

test("nothing is checked when enforcement is off", async () => {
  const { context, error } = await run(
    social(undefined, { idToken: { token: "t" } }),
    off,
  );
  assert.equal(error, null);
  assert.deepEqual(context, []);
});

const deleteIntent = (extra: Record<string, unknown> = {}) => ({
  path: "/sign-in/social",
  body: { additionalData: { intent: "delete-account", ...extra } },
});

test("the delete intent without documents is allowed and stored as trusted context", async () => {
  const { context, error } = await run(deleteIntent());
  assert.equal(error, null);
  assert.deepEqual(context, [{ legalIntent: "delete-account" }]);
});

test("the delete intent with null documents is allowed", async () => {
  const { context, error } = await run(deleteIntent({ accepted: null }));
  assert.equal(error, null);
  assert.deepEqual(context, [{ legalIntent: "delete-account" }]);
});

test("the delete intent with documents validates them as usual", async () => {
  const valid = await run(deleteIntent({ accepted: both }));
  assert.equal(valid.error, null);
  assert.deepEqual(valid.context, [{ legalAccepted: both }]);

  const invalid = await run(
    deleteIntent({ accepted: [{ slug: "legal-notice", version: "2" }] }),
  );
  expectBadRequest(invalid.error, "LEGAL_ACCEPTANCE_MISSING");
});

test("an unknown intent without documents is rejected as missing acceptance", async () => {
  const { context, error } = await run({
    path: "/sign-in/social",
    body: { additionalData: { intent: "something-else" } },
  });
  expectBadRequest(error, "LEGAL_ACCEPTANCE_MISSING");
  assert.deepEqual(context, []);
});

test("the delete intent never bypasses the identity token rule", async () => {
  const { context, error } = await run({
    ...deleteIntent(),
    body: { ...deleteIntent().body, idToken: "t" },
  });
  expectBadRequest(error, "LEGAL_ID_TOKEN_NOT_SUPPORTED");
  assert.deepEqual(context, []);
});

test("the delete intent is ignored when enforcement is off", async () => {
  const { context, error } = await run(deleteIntent(), off);
  assert.equal(error, null);
  assert.deepEqual(context, []);
});
