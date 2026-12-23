// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import test from "node:test";
import assert from "node:assert/strict";
import { createAuthGuard } from "./auth.ts";
import type { AuthDeps } from "./auth.ts";

const pending = {
  upToDate: false,
  pending: [{ slug: "legal-notice" as const, version: "2" }],
};
const upToDate = { upToDate: true, pending: [] };

const run = async (
  middleware: ReturnType<typeof createAuthGuard>,
  req: Record<string, unknown>,
) => {
  let status = 0;
  let body: unknown;
  let nextCalled = false;
  const res = {
    status(code: number) {
      status = code;
      return res;
    },
    json(value: unknown) {
      body = value;
      return res;
    },
  };
  await middleware(req as never, res as never, () => {
    nextCalled = true;
  });
  return { status, body, nextCalled };
};

const withUser = { session: { user: { id: "u1" } } };

const deps = (
  status = upToDate,
  required = true,
): AuthDeps & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    isLegalRequired: () => required,
    getLegalStatus: async (userId) => {
      calls.push(userId);
      return status;
    },
  };
};

test("no session answers 401", async () => {
  const d = deps();
  const out = await run(createAuthGuard(true, d), {});
  assert.equal(out.status, 401);
  assert.equal(out.nextCalled, false);
  assert.equal(d.calls.length, 0);
});

test("a user with nothing pending continues", async () => {
  const out = await run(createAuthGuard(true, deps(upToDate)), withUser);
  assert.equal(out.nextCalled, true);
  assert.equal(out.status, 0);
});

test("a user with pending documents gets 403 and the pending list", async () => {
  const d = deps(pending);
  const out = await run(createAuthGuard(true, d), withUser);
  assert.equal(out.status, 403);
  assert.equal(out.nextCalled, false);
  assert.deepEqual(d.calls, ["u1"]);
  assert.equal(
    (out.body as { code: string }).code,
    "LEGAL_REACCEPTANCE_REQUIRED",
  );
  assert.deepEqual((out.body as { pending: unknown }).pending, pending.pending);
});

test("the variant without the legal check lets a pending user through", async () => {
  const d = deps(pending);
  const out = await run(createAuthGuard(false, d), withUser);
  assert.equal(out.nextCalled, true);
  assert.equal(d.calls.length, 0);
});

test("the variant without the legal check still needs a session", async () => {
  const out = await run(createAuthGuard(false, deps(pending)), {});
  assert.equal(out.status, 401);
});

test("internal requests are not blocked and are not looked up", async () => {
  const d = deps(pending);
  const out = await run(createAuthGuard(true, d), {
    isInternalRequest: true,
  });
  assert.equal(out.nextCalled, true);
  assert.equal(d.calls.length, 0);
});

test("nothing is checked when enforcement is off", async () => {
  const d = deps(pending, false);
  const out = await run(createAuthGuard(true, d), withUser);
  assert.equal(out.nextCalled, true);
  assert.equal(d.calls.length, 0);
});

test("a lookup failure answers 500 and does not let the request through", async () => {
  const d: AuthDeps = {
    isLegalRequired: () => true,
    getLegalStatus: async () => {
      throw new Error("db down");
    },
  };
  const out = await run(createAuthGuard(true, d), withUser);
  assert.equal(out.status, 500);
  assert.equal(out.nextCalled, false);
});
