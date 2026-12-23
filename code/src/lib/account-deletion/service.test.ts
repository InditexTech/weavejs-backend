// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

// Drives the real better-auth pipeline (memory adapter, stubbed GitHub token
// endpoint) with the account deletion options.

import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import {
  createDeleteUserOptions,
  SESSION_FRESH_AGE_SECONDS,
  type AccountDeletionDeps,
} from "./service.ts";

const BASE = "http://localhost:3998";
const EMAIL = "erase-me@example.com";
const originalFetch = globalThis.fetch;

type Entry = {
  level: "info" | "error";
  fields: Record<string, unknown>;
  message: string;
};

const makeDeps = (overrides: Partial<AccountDeletionDeps> = {}) => {
  const logs: Entry[] = [];
  const calls = { deleteData: [] as string[], blobs: [] as unknown[] };
  const deps: AccountDeletionDeps = {
    deleteData: async (userId) => {
      calls.deleteData.push(userId);
      return {
        owners: { roomIds: ["r1"], pageIds: ["p1"], presentationModeIds: [] },
        roomsDeleted: 1,
        membershipsRemoved: 2,
      };
    },
    startBlobCleanup: async (owners) => {
      calls.blobs.push(owners);
      return { deleted: 3, failed: 0 };
    },
    log: {
      info: (fields, message) => logs.push({ level: "info", fields, message }),
      error: (fields, message) =>
        logs.push({ level: "error", fields, message }),
    },
    ...overrides,
  };
  return { deps, logs, calls };
};

const makeAuth = (deps: AccountDeletionDeps) => {
  const db = { user: [], session: [], account: [], verification: [] };
  const auth = betterAuth({
    baseURL: BASE,
    secret: "test-secret-test-secret-test-secret-1234",
    trustedOrigins: [BASE],
    database: memoryAdapter(db),
    emailAndPassword: { enabled: false },
    advanced: { ipAddress: { disableIpTracking: true } },
    session: { freshAge: SESSION_FRESH_AGE_SECONDS },
    user: { deleteUser: createDeleteUserOptions(deps) },
    socialProviders: {
      github: {
        clientId: "id",
        clientSecret: "secret",
        getUserInfo: async () => ({
          user: {
            id: "gh-1",
            name: "Erase Me",
            email: EMAIL,
            emailVerified: true,
          },
          data: { id: 1 },
        }),
      },
    },
  });
  return { auth, db };
};

const signIn = async (auth: ReturnType<typeof makeAuth>["auth"]) => {
  const start = await auth.handler(
    new Request(`${BASE}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE },
      body: JSON.stringify({ provider: "github", callbackURL: "/" }),
    }),
  );
  const { url } = (await start.clone().json()) as { url: string };
  const state = new URL(url).searchParams.get("state");
  const startCookies = start.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  const done = await auth.handler(
    new Request(`${BASE}/api/auth/callback/github?code=abc&state=${state}`, {
      headers: { cookie: startCookies },
    }),
  );
  return done.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
};

const deleteAccount = (
  auth: ReturnType<typeof makeAuth>["auth"],
  cookie: string,
) =>
  auth.handler(
    new Request(`${BASE}/api/auth/delete-user`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE, cookie },
      body: JSON.stringify({}),
    }),
  );

before(() => {
  globalThis.fetch = (async (input: unknown, init?: unknown) => {
    const target = String(
      typeof input === "object" && input !== null && "url" in input
        ? (input as { url: string }).url
        : input,
    );
    if (target.startsWith("https://github.com/login/oauth/access_token")) {
      return new Response(
        JSON.stringify({ access_token: "at", token_type: "bearer", scope: "" }),
        { headers: { "content-type": "application/json" } },
      );
    }
    return originalFetch(input as RequestInfo, init as RequestInit);
  }) as typeof fetch;
});

after(() => {
  globalThis.fetch = originalFetch;
});

test("a fresh session deletes the account and its data", async () => {
  const { deps, logs, calls } = makeDeps();
  const { auth, db } = makeAuth(deps);
  const cookie = await signIn(auth);
  const userId = (db.user[0] as { id: string }).id;

  const res = await deleteAccount(auth, cookie);

  assert.equal(res.status, 200);
  assert.deepEqual(calls.deleteData, [userId]);
  assert.equal(db.user.length, 0);
  assert.equal(db.session.length, 0);
  assert.equal(calls.blobs.length, 1);
  assert.deepEqual(
    logs.map((entry) => entry.message),
    [
      "account deletion started",
      "account data erased",
      "account deletion completed",
      "account blob cleanup finished",
    ].sort(
      (a, b) =>
        logs.findIndex((l) => l.message === a) -
        logs.findIndex((l) => l.message === b),
    ),
  );
});

test("a stale session answers SESSION_EXPIRED and deletes nothing", async () => {
  const { deps, calls } = makeDeps();
  const { auth, db } = makeAuth(deps);
  const cookie = await signIn(auth);
  (db.session[0] as { createdAt: Date }).createdAt = new Date(
    Date.now() - 10 * 60 * 1000,
  );

  const res = await deleteAccount(auth, cookie);

  assert.equal(res.status, 400);
  assert.equal(
    ((await res.json()) as { code: string }).code,
    "SESSION_EXPIRED",
  );
  assert.deepEqual(calls.deleteData, []);
  assert.equal(db.user.length, 1);
});

test("a request without a session deletes nothing", async () => {
  const { deps, calls } = makeDeps();
  const { auth } = makeAuth(deps);

  const res = await deleteAccount(auth, "");

  assert.ok(res.status === 401 || res.status === 400);
  assert.deepEqual(calls.deleteData, []);
});

test("a failure in beforeDelete leaves the user and a retry completes", async () => {
  let attempts = 0;
  const { deps, logs, calls } = makeDeps({
    deleteData: async (userId) => {
      attempts++;
      if (attempts === 1) {
        throw new Error("boom for erase-me@example.com");
      }
      calls.deleteData.push(userId);
      return {
        owners: { roomIds: [], pageIds: [], presentationModeIds: [] },
        roomsDeleted: 0,
        membershipsRemoved: 0,
      };
    },
  });
  const { auth, db } = makeAuth(deps);
  const cookie = await signIn(auth);

  const failed = await deleteAccount(auth, cookie);

  assert.ok(failed.status >= 400);
  assert.equal(db.user.length, 1);
  assert.equal(db.session.length, 1);
  assert.equal(calls.blobs.length, 0);
  assert.ok(
    logs.some(
      (e) => e.level === "error" && e.message === "account deletion failed",
    ),
  );

  const retried = await deleteAccount(auth, cookie);

  assert.equal(retried.status, 200);
  assert.equal(db.user.length, 0);
});

test("the audit log has event ids and counts, never personal data", async () => {
  let attempts = 0;
  const { deps, logs } = makeDeps({
    deleteData: async () => {
      attempts++;
      if (attempts === 1) {
        throw new Error(`failed for ${EMAIL}`);
      }
      return {
        owners: { roomIds: ["r1"], pageIds: [], presentationModeIds: [] },
        roomsDeleted: 1,
        membershipsRemoved: 0,
      };
    },
  });
  const { auth, db } = makeAuth(deps);
  const cookie = await signIn(auth);
  const userId = (db.user[0] as { id: string }).id;

  await deleteAccount(auth, cookie);
  await deleteAccount(auth, cookie);
  await new Promise((resolve) => setTimeout(resolve, 10));

  const serialized = JSON.stringify(logs);
  assert.ok(logs.length >= 4);
  assert.ok(!serialized.includes(userId), "no user id");
  assert.ok(!serialized.includes(EMAIL), "no email");
  assert.ok(!serialized.includes("Erase Me"), "no name");
  assert.ok(!serialized.includes("gh-1"), "no provider account id");
  for (const entry of logs) {
    assert.equal(typeof entry.fields.eventId, "string");
  }
  const completed = logs.find((e) => e.message === "account data erased");
  assert.equal(completed?.fields.roomsDeleted, 1);
});

test("a failing blob cleanup does not fail the deletion", async () => {
  const { deps, logs } = makeDeps({
    startBlobCleanup: async () => {
      throw new Error("storage down");
    },
  });
  const { auth, db } = makeAuth(deps);
  const cookie = await signIn(auth);

  const res = await deleteAccount(auth, cookie);
  await new Promise((resolve) => setTimeout(resolve, 10));

  assert.equal(res.status, 200);
  assert.equal(db.user.length, 0);
  assert.ok(logs.some((e) => e.message === "account blob cleanup failed"));
});
