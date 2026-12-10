// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { Express, Router } from "express";
import { getCorsMiddleware } from "@/middlewares/cors.js";
import { setupBodyParserMiddleware } from "@/middlewares/body-parser.js";
import { session } from "@/middlewares/session.js";
import { authWithoutLegal } from "@/middlewares/auth.js";
import { getLegalStatusController } from "./getLegalStatus.js";
import { postLegalAcceptanceController } from "./postLegalAcceptance.js";
import { getAccountDeletionPreviewController } from "./getAccountDeletionPreview.js";
import { accountDeletionPreviewRateLimit } from "@/middlewares/api-rate-limit.js";

export const LEGAL_BASE_PATH = "/api/legal";

export function setupLegalRouter(app: Express) {
  const router: Router = Router();

  const cors = getCorsMiddleware(LEGAL_BASE_PATH);

  router.options("*", cors);

  setupBodyParserMiddleware(router, LEGAL_BASE_PATH);

  // These routes must stay reachable while a re-acceptance is pending, so they
  // use the guard that only requires a session.
  router.get(
    "/acceptance/status",
    cors,
    session,
    authWithoutLegal,
    getLegalStatusController(),
  );
  router.post(
    "/acceptance",
    cors,
    session,
    authWithoutLegal,
    postLegalAcceptanceController(),
  );

  // Reachable while a re-acceptance is pending, because deleting the account
  // must not require accepting new documents.
  router.get(
    "/account-deletion/preview",
    cors,
    session,
    accountDeletionPreviewRateLimit,
    authWithoutLegal,
    getAccountDeletionPreviewController(),
  );

  app.use(LEGAL_BASE_PATH, router);
}
