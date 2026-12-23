// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

// Drives the real better-auth pipeline (kysely adapter on the auth schema,
// stubbed GitHub token endpoint) with the legal hooks and the account
// deletion options, against a real PostgreSQL where all migrations were
// applied. Skipped unless RETENTION_TEST_DATABASE_URL is set.

import test, { after, afterEach, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { betterAuth } from "better-auth";
import { kyselyAdapter } from "@better-auth/kysely-adapter";
import { Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import { Sequelize } from "sequelize";
import { acquireIntegrationLock } from "../../actions/room-retention/integrationLock.ts";
import type { TransactionalPool } from "../../actions/room-retention/database.ts";
import { defineLegalAcceptanceModel } from "../../database/models/legal-acceptance.ts";
import { authBeforeHook, sessionCreateBefore } from "../legal/auth-hooks.ts";
import { resetLegalConfigCache } from "../legal/config.ts";
import { setupLogger } from "../../logger/logger.ts";
import { deleteUserData } from "./deleteUserData.ts";
import {
  createDeleteUserOptions,
  SESSION_FRESH_AGE_SECONDS,
} from "./service.ts";

const url = process.env.RETENTION_TEST_DATABASE_URL;
const skip = url ? false : "RETENTION_TEST_DATABASE_URL is not set";

const BASE = "http://localhost:3997";
const prefix = `ac${randomUUID().slice(0, 8)}-`;
const originalFetch = globalThis.fetch;

const docs = (notice: string, privacy: string) =>
  JSON.stringify({
    "legal-notice": [{ version: notice, material: true }],
    "privacy-policy": [{ version: privacy, material: true }],
  });
const accepted = (notice: string, privacy: string) => [
  { slug: "legal-notice", version: notice },
  { slug: "privacy-policy", version: privacy },
];

const setDocuments = (notice: string, privacy: string) => {
  process.env.LEGAL_DOCUMENTS = docs(notice, privacy);
  process.env.LEGAL_ACCEPTANCE_REQUIRED = "true";
  resetLegalConfigCache();
};

let pool: Pool;
let authPool: Pool;
let sequelize: Sequelize;
let releaseLock: (() => Promise<void>) | undefined;
let provider = { id: 0, email: "" };
let providerCounter = 1000;
const blobCalls: unknown[] = [];
let failErasureOnce = false;

const appDb = (): TransactionalPool => ({
  query: pool.query.bind(pool) as TransactionalPool["query"],
  connect: async () => {
    const client = await pool.connect();
    const query = client.query.bind(client) as (
      text: string,
      params?: unknown[],
    ) => Promise<unknown>;
    return {
      release: client.release.bind(client),
      query: (async (text: string, params?: unknown[]) => {
        if (
          failErasureOnce &&
          text.startsWith("DELETE FROM weavejs_room_access")
        ) {
          failErasureOnce = false;
          throw new Error("forced failure");
        }
        return query(text, params);
      }) as never,
    };
  },
});

const makeAuth = () =>
  betterAuth({
    baseURL: BASE,
    secret: "test-secret-test-secret-test-secret-1234",
    trustedOrigins: [BASE],
    database: kyselyAdapter(
      new Kysely<unknown>({ dialect: new PostgresDialect({ pool: authPool }) }),
      { type: "postgres" },
    ),
    emailAndPassword: { enabled: false },
    advanced: { ipAddress: { disableIpTracking: true } },
    session: { freshAge: SESSION_FRESH_AGE_SECONDS },
    hooks: { before: authBeforeHook },
    databaseHooks: { session: { create: { before: sessionCreateBefore } } },
    user: {
      deleteUser: createDeleteUserOptions({
        deleteData: (userId) => deleteUserData(appDb(), userId),
        startBlobCleanup: async (owners) => {
          blobCalls.push(owners);
          return { deleted: 0, failed: 0 };
        },
        log: { info: () => {}, error: () => {} },
      }),
    },
    socialProviders: {
      github: {
        clientId: "id",
        clientSecret: "secret",
        getUserInfo: async () => ({
          user: {
            id: String(provider.id),
            name: "Erase Me",
            email: provider.email,
            emailVerified: true,
          },
          data: { id: provider.id },
        }),
      },
    },
  });

type Auth = ReturnType<typeof makeAuth>;

const cookiesOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

const signIn = async (
  auth: Auth,
  additionalData: Record<string, unknown>,
): Promise<{ response: Response; cookie: string }> => {
  const start = await auth.handler(
    new Request(`${BASE}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE },
      body: JSON.stringify({
        provider: "github",
        callbackURL: "/",
        additionalData,
      }),
    }),
  );
  assert.equal(start.status, 200);
  const { url: authorizeUrl } = (await start.clone().json()) as { url: string };
  const state = new URL(authorizeUrl).searchParams.get("state");
  const response = await auth.handler(
    new Request(`${BASE}/api/auth/callback/github?code=abc&state=${state}`, {
      headers: { cookie: cookiesOf(start) },
    }),
  );
  return { response, cookie: cookiesOf(response) };
};

const deleteAccount = (auth: Auth, cookie: string) =>
  auth.handler(
    new Request(`${BASE}/api/auth/delete-user`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE, cookie },
      body: JSON.stringify({}),
    }),
  );

const newUser = () => {
  const name = randomUUID().slice(0, 8);
  provider = { id: ++providerCounter, email: `${prefix}${name}@example.com` };
  return provider.email;
};

const userIdOf = async (email: string): Promise<string | undefined> => {
  const { rows } = await pool.query(
    `SELECT id FROM auth."user" WHERE email = $1`,
    [email],
  );
  return rows[0]?.id;
};

const count = async (sql: string, params: unknown[]): Promise<number> => {
  const { rows } = await pool.query(sql, params);
  return rows[0].total;
};

const authRows = async (userId: string) => ({
  users: await count(
    `SELECT count(*)::int AS total FROM auth."user" WHERE id = $1`,
    [userId],
  ),
  sessions: await count(
    `SELECT count(*)::int AS total FROM auth."session" WHERE "userId" = $1`,
    [userId],
  ),
  accounts: await count(
    `SELECT count(*)::int AS total FROM auth."account" WHERE "userId" = $1`,
    [userId],
  ),
});

const legalRows = (userId: string) =>
  count(
    `SELECT count(*)::int AS total FROM weavejs_legal_acceptance WHERE "userId" = $1`,
    [userId],
  );

const insertRoom = async (name: string, owner: string, role = "owner") => {
  const roomId = `${prefix}${name}`;
  await pool.query(
    `INSERT INTO weavejs_room ("roomId", name, kind, status, "createdAt", "updatedAt")
     VALUES ($1, $1, 'room', 'active', now(), now())
     ON CONFLICT DO NOTHING`,
    [roomId],
  );
  await pool.query(
    `INSERT INTO weavejs_room_user ("roomId", "userId", role) VALUES ($1, $2, $3)`,
    [roomId, owner, role],
  );
  return roomId;
};

const roomCount = (roomId: string) =>
  count(`SELECT count(*)::int AS total FROM weavejs_room WHERE "roomId" = $1`, [
    roomId,
  ]);

before(async () => {
  if (!url) return;
  process.env.LOG_LEVEL = "silent";
  setupLogger();
  releaseLock = await acquireIntegrationLock(url);
  pool = new Pool({ connectionString: url, max: 4 });
  authPool = new Pool({
    connectionString: url,
    max: 3,
    options: "-c search_path=auth",
  });
  sequelize = new Sequelize(url, { logging: false });
  defineLegalAcceptanceModel(sequelize);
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

afterEach(() => {
  failErasureOnce = false;
  blobCalls.length = 0;
});

after(async () => {
  if (!url) return;
  globalThis.fetch = originalFetch;
  delete process.env.LEGAL_DOCUMENTS;
  delete process.env.LEGAL_ACCEPTANCE_REQUIRED;
  resetLegalConfigCache();
  for (const table of ["weavejs_thread", "weavejs_task", "weavejs_room"]) {
    await pool.query(`DELETE FROM ${table} WHERE "roomId" LIKE $1`, [
      `${prefix}%`,
    ]);
  }
  await pool.query(
    `DELETE FROM weavejs_legal_acceptance WHERE "userId" IN (SELECT id FROM auth."user" WHERE email LIKE $1)`,
    [`${prefix}%`],
  );
  await pool.query(`DELETE FROM auth."user" WHERE email LIKE $1`, [
    `${prefix}%`,
  ]);
  await sequelize.close();
  await authPool.end();
  await pool.end();
  await releaseLock?.();
});

test(
  "deleting the account erases application and auth data",
  { skip },
  async () => {
    setDocuments("1", "p1");
    const auth = makeAuth();
    const email = newUser();
    const { response, cookie } = await signIn(auth, {
      accepted: accepted("1", "p1"),
    });
    assert.equal(response.status, 302);
    const userId = (await userIdOf(email))!;
    assert.ok(userId);

    const owned = await insertRoom("e2e-owned", userId);
    const archived = await insertRoom("e2e-archived", userId);
    await pool.query(
      `UPDATE weavejs_room SET status = 'archived' WHERE "roomId" = $1`,
      [archived],
    );
    await pool.query(
      `INSERT INTO weavejs_page ("pageId", "roomId", name, position, status)
     VALUES ($1, $2, 'p', 1, 'active')`,
      [`${prefix}e2e-page`, owned],
    );
    const other = await insertRoom("e2e-other", `${prefix}someone-else`);
    await pool.query(
      `INSERT INTO weavejs_room_user ("roomId", "userId", role) VALUES ($1, $2, 'user')`,
      [other, userId],
    );
    await pool.query(
      `INSERT INTO weavejs_thread ("threadId", "userId", "roomId", "userMetadata", x, y, status)
     VALUES ($1, $2, $3, '{}', 0, 0, 'active')`,
      [`${prefix}e2e-thread`, userId, other],
    );
    assert.equal((await authRows(userId)).sessions, 1);
    assert.equal(await legalRows(userId), 2);

    const res = await deleteAccount(auth, cookie);

    assert.equal(res.status, 200);
    assert.deepEqual(await authRows(userId), {
      users: 0,
      sessions: 0,
      accounts: 0,
    });
    assert.equal(await roomCount(owned), 0);
    assert.equal(await roomCount(archived), 0);
    assert.equal(await roomCount(other), 1);
    assert.equal(
      await count(
        `SELECT count(*)::int AS total FROM weavejs_room_user WHERE "userId" = $1`,
        [userId],
      ),
      0,
    );
    assert.equal(
      await count(
        `SELECT count(*)::int AS total FROM weavejs_thread WHERE "userId" = $1`,
        [userId],
      ),
      1,
    );
    assert.equal(await legalRows(userId), 2);
    assert.equal(blobCalls.length, 1);
    assert.deepEqual(
      (blobCalls[0] as { roomIds: string[] }).roomIds.sort(),
      [archived, owned].sort(),
    );
  },
);

test(
  "a failed erasure leaves the user and a retry completes",
  { skip },
  async () => {
    setDocuments("1", "p1");
    const auth = makeAuth();
    const email = newUser();
    const { cookie } = await signIn(auth, { accepted: accepted("1", "p1") });
    const userId = (await userIdOf(email))!;
    const room = await insertRoom("retry-owned", userId);
    failErasureOnce = true;

    const failed = await deleteAccount(auth, cookie);

    assert.ok(failed.status >= 400);
    assert.deepEqual(await authRows(userId), {
      users: 1,
      sessions: 1,
      accounts: 1,
    });
    assert.equal(await roomCount(room), 1);

    const retried = await deleteAccount(auth, cookie);

    assert.equal(retried.status, 200);
    assert.deepEqual(await authRows(userId), {
      users: 0,
      sessions: 0,
      accounts: 0,
    });
    assert.equal(await roomCount(room), 0);
  },
);

test(
  "a retry after the application data was erased deletes the user",
  { skip },
  async () => {
    setDocuments("1", "p1");
    const auth = makeAuth();
    const email = newUser();
    const { cookie } = await signIn(auth, { accepted: accepted("1", "p1") });
    const userId = (await userIdOf(email))!;
    const room = await insertRoom("partial-owned", userId);

    await deleteUserData(appDb(), userId);
    assert.equal(await roomCount(room), 0);
    assert.equal((await authRows(userId)).users, 1);

    const res = await deleteAccount(auth, cookie);

    assert.equal(res.status, 200);
    assert.deepEqual(await authRows(userId), {
      users: 0,
      sessions: 0,
      accounts: 0,
    });
  },
);

test(
  "a user with a pending re-acceptance re-authenticates for deletion without accepting",
  { skip },
  async () => {
    setDocuments("1", "p1");
    const auth = makeAuth();
    const email = newUser();
    await signIn(auth, { accepted: accepted("1", "p1") });
    const userId = (await userIdOf(email))!;
    const room = await insertRoom("pending-owned", userId);
    assert.equal(await legalRows(userId), 2);

    setDocuments("2", "p2");

    const { response, cookie } = await signIn(auth, {
      intent: "delete-account",
    });

    assert.equal(response.status, 302);
    assert.doesNotMatch(response.headers.get("location") ?? "", /error=/);
    assert.equal(
      await legalRows(userId),
      2,
      "no acceptance record was written",
    );
    assert.ok(cookie.includes("session_token"));

    const res = await deleteAccount(auth, cookie);

    assert.equal(res.status, 200);
    assert.deepEqual(await authRows(userId), {
      users: 0,
      sessions: 0,
      accounts: 0,
    });
    assert.equal(await roomCount(room), 0);
    assert.equal(await legalRows(userId), 2);
  },
);

test(
  "a new user cannot use the delete intent to get a session",
  { skip },
  async () => {
    setDocuments("1", "p1");
    const auth = makeAuth();
    const email = newUser();

    const { response, cookie } = await signIn(auth, {
      intent: "delete-account",
    });

    assert.equal(response.status, 302);
    assert.match(response.headers.get("location") ?? "", /error=/);
    assert.ok(!cookie.includes("session_token"));
    const userId = await userIdOf(email);
    if (userId) {
      assert.equal((await authRows(userId)).sessions, 0);
      assert.equal(await legalRows(userId), 0);
    }
  },
);

test("a stale session cannot delete the account", { skip }, async () => {
  setDocuments("1", "p1");
  const auth = makeAuth();
  const email = newUser();
  const { cookie } = await signIn(auth, { accepted: accepted("1", "p1") });
  const userId = (await userIdOf(email))!;
  await pool.query(
    `UPDATE auth."session" SET "createdAt" = now() - interval '10 minutes' WHERE "userId" = $1`,
    [userId],
  );

  const res = await deleteAccount(auth, cookie);

  assert.equal(res.status, 400);
  assert.equal(
    ((await res.json()) as { code: string }).code,
    "SESSION_EXPIRED",
  );
  assert.equal((await authRows(userId)).users, 1);
});
