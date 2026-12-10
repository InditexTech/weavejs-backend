// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import path from "node:path";
import express, { type Express } from "express";
import { setupHttpLoggerMiddleware } from "./middlewares/http-logger.js";
// import { setupHttpResponseHeadersMiddleware } from "./middlewares/http-response-headers.js";
import { setupApiV1Router } from "./api/v1/router.js";
import { setupApiV2Router } from "./api/v2/router.js";
import { setupHealthChecksRouter } from "./api/health-checks/router.js";
import { setLogLevel } from "@azure/logger";
import { getLogger } from "./logger/logger.js";
import { setupApiV3Router } from "./api/v3/router.js";
import { setupLegalRouter } from "./api/legal/router.js";
import { getServiceConfig } from "./config/config.js";
import { assertLegalStartup, getLegalConfig } from "./lib/legal/config.js";
import { toNodeHandler } from "better-auth/node";
import { getAuth } from "@/lib/auth.js";
import { getCorsMiddleware } from "./middlewares/cors.js";
import { getOriginGuardMiddleware } from "./middlewares/origin-guard.js";
import { session } from "./middlewares/session.js";
import { accountDeletionRateLimit } from "./middlewares/api-rate-limit.js";

setLogLevel("verbose");

let app: Express | null = null;

export function getApp() {
  if (!app) {
    throw new Error("Weave.js backend not initialized");
  }

  return app;
}

export function setupApp() {
  // Setup the service
  app = express();

  if (!app) {
    throw new Error("Failed to create Weave.js backend app");
  }

  const config = getServiceConfig();

  // Fail at startup, only in the API process, when the legal config is invalid
  assertLegalStartup(getLegalConfig(), config.features.threads);

  // Setup Middlewares
  setupHttpLoggerMiddleware(app);
  // setupHttpResponseHeadersMiddleware(app);

  // Setup Health Checks Router
  setupHealthChecksRouter(app);

  // Setup Auth / Authz
  const cors = getCorsMiddleware("/api/auth/*");
  const auth = getAuth();
  // Limits account deletion per user: the session is resolved first because
  // the better-auth handler below runs before the session middleware
  app.post(
    "/api/auth/delete-user",
    cors,
    session,
    accountDeletionRateLimit,
  );
  app.all("/api/auth/*", cors, toNodeHandler(auth));

  // Reject mutating browser requests from origins outside the allowlist
  app.use(
    ["/api/v1", "/api/v2", "/api/v3", "/api/legal"],
    getOriginGuardMiddleware(config.cors.allowedOrigins),
  );

  // Setup Routers
  setupLegalRouter(app);
  setupApiV1Router(app);
  setupApiV2Router(app);
  if (config.features.workloads) {
    setupApiV3Router(app);
  }

  // Serve static files
  const staticFilesPath = path.join(process.cwd(), "assets");
  const logger = getLogger().child({ module: "app" });
  logger.info(`Static files served from: ${staticFilesPath}`);
  app.use(
    "/assets",
    express.static(staticFilesPath, {
      setHeaders(res) {
        res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
        res.setHeader("Access-Control-Allow-Origin", "http://localhost:3000");
      },
    }),
  );

  return app;
}
