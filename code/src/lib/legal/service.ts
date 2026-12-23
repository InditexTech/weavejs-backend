// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { listLegalAcceptancesByUser } from "@/database/controllers/legal-acceptance.js";
import { getLegalConfig } from "./config.js";
import { computeLegalStatus } from "./status.js";
import type { LegalStatus } from "./status.js";

export const getLegalStatusForUser = async (
  userId: string,
): Promise<LegalStatus> => {
  const rows = await listLegalAcceptancesByUser(userId);

  return computeLegalStatus(
    getLegalConfig(),
    rows.map((row) => ({
      slug: row.documentSlug,
      version: row.documentVersion,
    })),
  );
};
