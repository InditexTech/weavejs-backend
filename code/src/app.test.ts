// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import test, { afterEach, mock } from "node:test";
import assert from "node:assert/strict";

let threads = false;

const noop = () => undefined;
const passthrough = () => (_req: unknown, _res: unknown, next: () => void) =>
  next();

mock.module("./config/config.js", {
  namedExports: {
    getServiceConfig: () => ({
      features: { threads, workloads: false },
      cors: { allowedOrigins: [] },
    }),
  },
});
mock.module("./middlewares/http-logger.js", {
  namedExports: { setupHttpLoggerMiddleware: noop },
});
mock.module("./api/v1/router.js", {
  namedExports: { setupApiV1Router: noop },
});
mock.module("./api/v2/router.js", {
  namedExports: { setupApiV2Router: noop },
});
mock.module("./api/v3/router.js", {
  namedExports: { setupApiV3Router: noop },
});
mock.module("./api/health-checks/router.js", {
  namedExports: { setupHealthChecksRouter: noop },
});
mock.module("./api/legal/router.js", {
  namedExports: { setupLegalRouter: noop },
});
mock.module("./middlewares/cors.js", {
  namedExports: { getCorsMiddleware: passthrough },
});
mock.module("./middlewares/origin-guard.js", {
  namedExports: { getOriginGuardMiddleware: passthrough },
});
mock.module("@/lib/auth.js", {
  namedExports: { getAuth: () => ({}) },
});
mock.module("better-auth/node", {
  namedExports: { toNodeHandler: () => noop, fromNodeHeaders: () => ({}) },
});
mock.module("./logger/logger.js", {
  namedExports: {
    getLogger: () => ({ child: () => ({ info: noop, error: noop }) }),
  },
});

const { resetLegalConfigCache } = await import("./lib/legal/config.ts");
const { setupApp } = await import("./app.ts");

const DOCS = JSON.stringify({
  "legal-notice": [{ version: "1", material: true }],
  "privacy-policy": [{ version: "p1", material: true }],
});

const configure = (required: string, docs?: string) => {
  process.env.LEGAL_ACCEPTANCE_REQUIRED = required;
  if (docs === undefined) delete process.env.LEGAL_DOCUMENTS;
  else process.env.LEGAL_DOCUMENTS = docs;
  resetLegalConfigCache();
};

afterEach(() => {
  delete process.env.LEGAL_ACCEPTANCE_REQUIRED;
  delete process.env.LEGAL_DOCUMENTS;
  resetLegalConfigCache();
});

test("setupApp fails when enforcement is on and the database layer is off", () => {
  threads = false;
  configure("true", DOCS);
  assert.throws(() => setupApp(), /features\.threads/);
});

test("setupApp fails when enforcement is on and the documents are missing", () => {
  threads = true;
  configure("true");
  assert.throws(() => setupApp(), /LEGAL_DOCUMENTS/);
});

test("setupApp starts with enforcement on, valid documents and the database layer on", () => {
  threads = true;
  configure("true", DOCS);
  assert.doesNotThrow(() => setupApp());
});

test("setupApp starts with enforcement off even with the database layer off", () => {
  threads = false;
  configure("false");
  assert.doesNotThrow(() => setupApp());
});
