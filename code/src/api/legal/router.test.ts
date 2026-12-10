// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import test, { after, before, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import express from "express";
import type { NextFunction, Request, Response } from "express";

type Row = {
  userId: string;
  documentSlug: string;
  documentVersion: string;
  action: string;
  acceptedAt: Date;
};

let rows: Row[] = [];

mock.module("@/database/controllers/legal-acceptance.js", {
  namedExports: {
    createLegalAcceptances: async (
      userId: string,
      action: string,
      documents: { documentSlug: string; documentVersion: string }[],
    ) => {
      for (const d of documents) {
        const exists = rows.some(
          (r) =>
            r.userId === userId &&
            r.documentSlug === d.documentSlug &&
            r.documentVersion === d.documentVersion,
        );
        if (!exists)
          rows.push({ userId, action, acceptedAt: new Date(), ...d });
      }
    },
    listLegalAcceptancesByUser: async (userId: string) =>
      rows.filter((r) => r.userId === userId),
  },
});
let ownedRooms: Record<string, { roomId: string; name: string }[]> = {};
let failOwnedRooms = false;

mock.module("@/database/controllers/room.js", {
  namedExports: {
    listOwnedRooms: async (userId: string) => {
      if (failOwnedRooms) throw new Error("db down");
      return ownedRooms[userId] ?? [];
    },
  },
});
mock.module("@/logger/logger.js", {
  namedExports: {
    getLogger: () => ({ child: () => ({ error: () => {}, info: () => {} }) }),
  },
});
mock.module("@/middlewares/cors.js", {
  namedExports: {
    getCorsMiddleware:
      () => (_req: Request, _res: Response, next: NextFunction) =>
        next(),
  },
});
mock.module("@/middlewares/body-parser.js", {
  namedExports: {
    setupBodyParserMiddleware: (router: express.Router) =>
      router.use(express.json()),
  },
});
mock.module("@/middlewares/session.js", {
  namedExports: {
    session: (req: Request, _res: Response, next: NextFunction) => {
      const user = req.headers["x-test-user"];
      (req as { session?: unknown }).session =
        typeof user === "string" ? { user: { id: user } } : null;
      next();
    },
  },
});

const { resetLegalConfigCache } = await import("@/lib/legal/config.ts");
const { setupLegalRouter } = await import("./router.ts");
const { auth } = await import("@/middlewares/auth.ts");
const { getOriginGuardMiddleware } =
  await import("@/middlewares/origin-guard.ts");

const docs = (notice: unknown[]) =>
  JSON.stringify({
    "legal-notice": notice,
    "privacy-policy": [{ version: "p1", material: true }],
  });

const setDocs = (notice: unknown[], required = "true") => {
  process.env.LEGAL_DOCUMENTS = docs(notice);
  process.env.LEGAL_ACCEPTANCE_REQUIRED = required;
  resetLegalConfigCache();
};

let server: Server;
let base = "";

before(async () => {
  const app = express();
  app.use(
    ["/api/legal"],
    getOriginGuardMiddleware(["https://app.example.com"]),
  );
  setupLegalRouter(app);
  // Stands in for any session-protected route of the versioned APIs.
  app.get(
    "/api/v1/protected",
    (await import("@/middlewares/session.js")).session,
    auth,
    (_req, res) => {
      res.json({ ok: true });
    },
  );
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => {
  server.close();
  delete process.env.LEGAL_DOCUMENTS;
  delete process.env.LEGAL_ACCEPTANCE_REQUIRED;
  resetLegalConfigCache();
});

beforeEach(() => {
  rows = [];
  ownedRooms = {};
  failOwnedRooms = false;
  setDocs([{ version: "1", material: true }]);
});

const accept = (userId: string, slug: string, version: string) =>
  rows.push({
    userId,
    documentSlug: slug,
    documentVersion: version,
    action: "accept",
    acceptedAt: new Date(),
  });

const acceptAll = (userId: string, notice = "1") => {
  accept(userId, "legal-notice", notice);
  accept(userId, "privacy-policy", "p1");
};

const call = async (
  method: string,
  path: string,
  {
    user,
    body,
    headers,
  }: { user?: string; body?: unknown; headers?: Record<string, string> } = {},
) => {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(user ? { "x-test-user": user } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
};

const STATUS = "/api/legal/acceptance/status";
const POST = "/api/legal/acceptance";
const both = [
  { slug: "legal-notice", version: "1" },
  { slug: "privacy-policy", version: "p1" },
];

test("status: up to date", async () => {
  acceptAll("u1");
  const r = await call("GET", STATUS, { user: "u1" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { upToDate: true, pending: [] });
});

test("status: a user with no records has both documents pending", async () => {
  const r = await call("GET", STATUS, { user: "u1" });
  assert.equal(r.status, 200);
  assert.equal(r.body.upToDate, false);
  assert.deepEqual(r.body.pending, both);
});

test("status: a published material version becomes pending", async () => {
  acceptAll("u1");
  setDocs([
    { version: "1", material: true },
    { version: "2", material: true },
  ]);
  const r = await call("GET", STATUS, { user: "u1" });
  assert.deepEqual(r.body, {
    upToDate: false,
    pending: [{ slug: "legal-notice", version: "2" }],
  });
});

test("status: a published non-material version stays up to date", async () => {
  acceptAll("u1");
  setDocs([
    { version: "1", material: true },
    { version: "2", material: false },
  ]);
  const r = await call("GET", STATUS, { user: "u1" });
  assert.deepEqual(r.body, { upToDate: true, pending: [] });
});

test("status: no session answers 401", async () => {
  const r = await call("GET", STATUS);
  assert.equal(r.status, 401);
});

test("status: reachable while a re-acceptance is pending", async () => {
  const r = await call("GET", STATUS, { user: "u1" });
  assert.equal(r.status, 200);
});

test("status with enforcement off reports up to date without the documents", async () => {
  delete process.env.LEGAL_DOCUMENTS;
  process.env.LEGAL_ACCEPTANCE_REQUIRED = "false";
  resetLegalConfigCache();
  const r = await call("GET", STATUS, { user: "u1" });
  assert.deepEqual(r.body, { upToDate: true, pending: [] });
});

test("re-accept: pending documents are recorded as reaccept", async () => {
  setDocs([
    { version: "1", material: true },
    { version: "2", material: true },
  ]);
  acceptAll("u1", "1");
  const r = await call("POST", POST, {
    user: "u1",
    body: { accepted: [{ slug: "legal-notice", version: "2" }] },
  });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { upToDate: true, pending: [] });
  const added = rows.filter((x) => x.action === "reaccept");
  assert.deepEqual(
    added.map((x) => `${x.userId}:${x.documentSlug}:${x.documentVersion}`),
    ["u1:legal-notice:2"],
  );
});

test("re-accept: a missing pending slug is rejected and nothing is stored", async () => {
  const r = await call("POST", POST, {
    user: "u1",
    body: { accepted: [{ slug: "legal-notice", version: "1" }] },
  });
  assert.equal(r.status, 400);
  assert.equal(r.body.code, "LEGAL_ACCEPTANCE_MISSING");
  assert.equal(rows.length, 0);
});

test("re-accept: an outdated version is rejected", async () => {
  setDocs([
    { version: "1", material: true },
    { version: "2", material: true },
  ]);
  const r = await call("POST", POST, {
    user: "u1",
    body: { accepted: [{ slug: "legal-notice", version: "1" }, both[1]] },
  });
  assert.equal(r.status, 400);
  assert.equal(r.body.code, "LEGAL_VERSION_NOT_CURRENT");
  assert.equal(rows.length, 0);
});

test("re-accept: an unknown slug is rejected", async () => {
  const r = await call("POST", POST, {
    user: "u1",
    body: { accepted: [...both, { slug: "cookies", version: "1" }] },
  });
  assert.equal(r.status, 400);
  assert.equal(r.body.code, "LEGAL_DOCUMENT_UNKNOWN");
  assert.equal(rows.length, 0);
});

test("re-accept: posting the same versions twice is idempotent", async () => {
  const first = await call("POST", POST, {
    user: "u1",
    body: { accepted: both },
  });
  const second = await call("POST", POST, {
    user: "u1",
    body: { accepted: both },
  });
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(rows.length, 2);
});

test("re-accept: no body is rejected", async () => {
  const r = await call("POST", POST, { user: "u1" });
  assert.equal(r.status, 400);
});

test("re-accept: no session answers 401", async () => {
  const r = await call("POST", POST, { body: { accepted: both } });
  assert.equal(r.status, 401);
  assert.equal(rows.length, 0);
});

test("re-accept: a foreign origin is rejected like other mutating routes", async () => {
  const r = await call("POST", POST, {
    user: "u1",
    body: { accepted: both },
    headers: { origin: "https://evil.example.com" },
  });
  assert.equal(r.status, 403);
  assert.equal(rows.length, 0);
});

test("re-accept: an allowed origin works", async () => {
  const r = await call("POST", POST, {
    user: "u1",
    body: { accepted: both },
    headers: { origin: "https://app.example.com" },
  });
  assert.equal(r.status, 200);
});

test("re-accept with enforcement off answers 404", async () => {
  process.env.LEGAL_ACCEPTANCE_REQUIRED = "false";
  resetLegalConfigCache();
  const r = await call("POST", POST, { user: "u1", body: { accepted: both } });
  assert.equal(r.status, 404);
  assert.equal(r.body.code, "LEGAL_ACCEPTANCE_DISABLED");
});

test("a protected route answers 403 while pending and works after re-accepting", async () => {
  const blocked = await call("GET", "/api/v1/protected", { user: "u1" });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.code, "LEGAL_REACCEPTANCE_REQUIRED");
  assert.deepEqual(blocked.body.pending, both);

  assert.equal((await call("GET", STATUS, { user: "u1" })).status, 200);
  assert.equal(
    (await call("POST", POST, { user: "u1", body: { accepted: both } })).status,
    200,
  );

  const allowed = await call("GET", "/api/v1/protected", { user: "u1" });
  assert.equal(allowed.status, 200);
});

test("a protected route is never blocked when enforcement is off", async () => {
  process.env.LEGAL_ACCEPTANCE_REQUIRED = "false";
  resetLegalConfigCache();
  const r = await call("GET", "/api/v1/protected", { user: "u1" });
  assert.equal(r.status, 200);
});

const PREVIEW = "/api/legal/account-deletion/preview";

test("deletion preview: lists the owned rooms and their count", async () => {
  ownedRooms = {
    u1: [
      { roomId: "r1", name: "First" },
      { roomId: "r2", name: "Archived one" },
    ],
    u2: [{ roomId: "r3", name: "Not mine" }],
  };
  const r = await call("GET", PREVIEW, { user: "u1" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, {
    count: 2,
    rooms: [
      { roomId: "r1", name: "First" },
      { roomId: "r2", name: "Archived one" },
    ],
  });
});

test("deletion preview: a user without owned rooms gets an empty list", async () => {
  const r = await call("GET", PREVIEW, { user: "u1" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { count: 0, rooms: [] });
});

test("deletion preview: reachable while a re-acceptance is pending", async () => {
  const pending = await call("GET", "/api/v1/protected", { user: "u1" });
  assert.equal(pending.status, 403);
  assert.equal(pending.body.code, "LEGAL_REACCEPTANCE_REQUIRED");

  const r = await call("GET", PREVIEW, { user: "u1" });
  assert.equal(r.status, 200);
});

test("deletion preview: no session answers 401", async () => {
  const r = await call("GET", PREVIEW);
  assert.equal(r.status, 401);
});

test("deletion preview: a read failure answers 500", async () => {
  failOwnedRooms = true;
  const r = await call("GET", PREVIEW, { user: "u1" });
  assert.equal(r.status, 500);
});
