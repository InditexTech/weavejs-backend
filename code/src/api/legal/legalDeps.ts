// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { createLegalAcceptances } from "@/database/controllers/legal-acceptance.js";
import { getLegalConfig } from "@/lib/legal/config.js";
import type { LegalConfig } from "@/lib/legal/config.js";
import { getLegalStatusForUser } from "@/lib/legal/service.js";
import type { LegalStatus } from "@/lib/legal/status.js";
import { getLogger } from "@/logger/logger.js";

export type LegalControllerDeps = {
  getConfig: () => LegalConfig;
  getStatus: (userId: string) => Promise<LegalStatus>;
  saveReaccepted: (
    userId: string,
    documents: { documentSlug: string; documentVersion: string }[],
  ) => Promise<void>;
  logError: (message: string, error: unknown) => void;
};

export const defaultDeps: LegalControllerDeps = {
  getConfig: getLegalConfig,
  getStatus: getLegalStatusForUser,
  saveReaccepted: (userId, documents) =>
    createLegalAcceptances(userId, "reaccept", documents),
  logError: (message, error) =>
    getLogger()
      .child({ module: "legal-acceptance" })
      .error({ err: error }, message),
};
