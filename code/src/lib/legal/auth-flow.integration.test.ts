// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

// Drives the real better-auth pipeline (memory adapter, stubbed GitHub token
// endpoint) with the legal hooks, against a real PostgreSQL where all
// migrations were applied. Skipped unless LEGAL_TEST_DATABASE_URL is set.

import test, { after, afterEach, before } from "node:test";
import assert from "node:assert/strict";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { Sequelize } from "sequelize";
import {
  LegalAcceptanceModel,
  defineLegalAcceptanceModel,
} from "@/database/models/legal-acceptance.ts";
import { listLegalAcceptancesByUser } from "@/database/controllers/legal-acceptance.ts";
import { authBeforeHook, sessionCreateBefore } from "./auth-hooks.ts";
import { resetLegalConfigCache } from "./config.ts";
import { setupLogger } from "@/logger/logger.ts";

const url = process.env.LEGAL_TEST_DATABASE_URL;
const skip = url ? false : "LEGAL_TEST_DATABASE_URL is not set";

const BASE = "http://localhost:3999";
const DOCS = JSON.stringify({
  "legal-notice": [{ version: "1", material: true }],
  "privacy-policy": [{ version: "p1", material: true }],
});
const ACCEPTED = [
  { slug: "legal-notice", version: "1" },
  { slug: "privacy-policy", version: "p1" },
];

let sequelize: Sequelize;
const originalFetch = globalThis.fetch;
const createdUserIds: string[] = [];

const setEnforcement = (value: "true" | "false") => {
  process.env.LEGAL_DOCUMENTS = DOCS;
  process.env.LEGAL_ACCEPTANCE_REQUIRED = value;
  resetLegalConfigCache();
};

const makeAuth = () => {
  const db = { user: [], session: [], account: [], verification: [] };
  const auth = betterAuth({
    baseURL: BASE,
    secret: "test-secret-test-secret-test-secret-1234",
    trustedOrigins: [BASE],
    database: memoryAdapter(db),
    emailAndPassword: { enabled: false },
    advanced: { ipAddress: { disableIpTracking: true } },
    socialProviders: {
      github: {
        clientId: "id",
        clientSecret: "secret",
        getUserInfo: async () => ({
          user: {
            id: "gh-1",
            name: "Test",
            email: "legal-test@example.com",
            emailVerified: true,
          },
          data: { id: 1 },
        }),
      },
    },
    hooks: { before: authBeforeHook },
    databaseHooks: { session: { create: { before: sessionCreateBefore } } },
  });
  return { auth, db };
};

const startSignIn = async (
  auth: ReturnType<typeof makeAuth>["auth"],
  body: Record<string, unknown>,
) => {
  const res = await auth.handler(
    new Request(`${BASE}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE },
      body: JSON.stringify({ provider: "github", callbackURL: "/", ...body }),
    }),
  );
  return res;
};

const callback = async (
  auth: ReturnType<typeof makeAuth>["auth"],
  signIn: Response,
) => {
  const { url: authorizeUrl } = (await signIn.clone().json()) as {
    url: string;
  };
  const state = new URL(authorizeUrl).searchParams.get("state");
  const cookies = signIn.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return auth.handler(
    new Request(`${BASE}/api/auth/callback/github?code=abc&state=${state}`, {
      headers: { cookie: cookies },
    }),
  );
};

before(async () => {
  if (!url) return;
  process.env.LOG_LEVEL = "silent";
  setupLogger();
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

afterEach(async () => {
  if (!url) return;
  await LegalAcceptanceModel.destroy({ where: { userId: createdUserIds } });
  createdUserIds.length = 0;
});

after(async () => {
  if (!url) return;
  globalThis.fetch = originalFetch;
  delete process.env.LEGAL_DOCUMENTS;
  delete process.env.LEGAL_ACCEPTANCE_REQUIRED;
  resetLegalConfigCache();
  await sequelize.close();
});

test(
  "sign-in without acceptance is rejected before the redirect",
  { skip },
  async () => {
    setEnforcement("true");
    const { auth } = makeAuth();
    const res = await startSignIn(auth, {});
    assert.equal(res.status, 400);
    assert.equal(
      ((await res.json()) as { code: string }).code,
      "LEGAL_ACCEPTANCE_MISSING",
    );
  },
);

test("sign-in with an outdated version is rejected", { skip }, async () => {
  setEnforcement("true");
  const { auth } = makeAuth();
  const res = await startSignIn(auth, {
    additionalData: {
      accepted: [{ slug: "legal-notice", version: "0" }, ACCEPTED[1]],
    },
  });
  assert.equal(res.status, 400);
  assert.equal(
    ((await res.json()) as { code: string }).code,
    "LEGAL_VERSION_NOT_CURRENT",
  );
});

test(
  "sign-in with an identity token is rejected and creates no session",
  { skip },
  async () => {
    setEnforcement("true");
    const { auth, db } = makeAuth();
    const res = await startSignIn(auth, {
      idToken: { token: "x" },
      additionalData: { accepted: ACCEPTED },
    });
    assert.equal(res.status, 400);
    assert.equal(
      ((await res.json()) as { code: string }).code,
      "LEGAL_ID_TOKEN_NOT_SUPPORTED",
    );
    assert.equal(db.session.length, 0);
  },
);

test(
  "full flow: acceptance rows and a session are created",
  { skip },
  async () => {
    setEnforcement("true");
    const { auth, db } = makeAuth();

    const signIn = await startSignIn(auth, {
      additionalData: { accepted: ACCEPTED },
    });
    assert.equal(signIn.status, 200);

    const cb = await callback(auth, signIn);
    assert.equal(
      cb.status,
      302,
      `callback redirected to ${cb.headers.get("location")}`,
    );
    assert.equal(db.session.length, 1);

    const userId = (db.session[0] as { userId: string }).userId;
    createdUserIds.push(userId);
    const rows = await listLegalAcceptancesByUser(userId);
    assert.deepEqual(
      rows
        .map((r) => `${r.documentSlug}:${r.documentVersion}:${r.action}`)
        .sort(),
      ["legal-notice:1:accept", "privacy-policy:p1:accept"],
    );
  },
);

test(
  "repeating the sign-in does not duplicate rows and still signs in",
  { skip },
  async () => {
    setEnforcement("true");
    const { auth, db } = makeAuth();

    for (let i = 0; i < 2; i++) {
      const signIn = await startSignIn(auth, {
        additionalData: { accepted: ACCEPTED },
      });
      const cb = await callback(auth, signIn);
      assert.equal(cb.status, 302);
    }
    assert.equal(db.session.length, 2);
    const userId = (db.session[0] as { userId: string }).userId;
    createdUserIds.push(userId);
    assert.equal((await listLegalAcceptancesByUser(userId)).length, 2);
  },
);

test(
  "a callback whose state carries no validated acceptance creates no session",
  { skip },
  async () => {
    setEnforcement("false");
    const { auth, db } = makeAuth();
    const signIn = await startSignIn(auth, {});
    assert.equal(signIn.status, 200);

    setEnforcement("true");
    const cb = await callback(auth, signIn);
    assert.equal(cb.status, 302);
    assert.match(cb.headers.get("location") ?? "", /error=/);
    assert.equal(db.session.length, 0);
    assert.ok(
      db.user.length <= 1,
      "at most the user row can remain, never a session",
    );
  },
);

test("a write failure creates no session", { skip }, async () => {
  setEnforcement("true");
  const { auth, db } = makeAuth();
  const signIn = await startSignIn(auth, {
    additionalData: { accepted: ACCEPTED },
  });

  const original = LegalAcceptanceModel.bulkCreate;
  LegalAcceptanceModel.bulkCreate = (async () => {
    throw new Error("db down");
  }) as typeof LegalAcceptanceModel.bulkCreate;
  try {
    const cb = await callback(auth, signIn);
    assert.equal(cb.status, 302);
    assert.match(cb.headers.get("location") ?? "", /error=/);
    assert.equal(db.session.length, 0);
  } finally {
    LegalAcceptanceModel.bulkCreate = original;
  }
});

test(
  "enforcement off lets sign-in through with no rows",
  { skip },
  async () => {
    setEnforcement("false");
    const { auth, db } = makeAuth();
    const signIn = await startSignIn(auth, {});
    const cb = await callback(auth, signIn);
    assert.equal(cb.status, 302);
    assert.equal(db.session.length, 1);
    const userId = (db.session[0] as { userId: string }).userId;
    assert.equal((await listLegalAcceptancesByUser(userId)).length, 0);
  },
);
