// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { Request, Response, NextFunction } from "express";
import { getLegalConfig } from "@/lib/legal/config.js";
import { getLegalStatusForUser } from "@/lib/legal/service.js";
import type { LegalStatus } from "@/lib/legal/status.js";

export const LEGAL_REACCEPTANCE_REQUIRED = "LEGAL_REACCEPTANCE_REQUIRED";

export type AuthDeps = {
  isLegalRequired: () => boolean;
  getLegalStatus: (userId: string) => Promise<LegalStatus>;
};

const defaultDeps: AuthDeps = {
  isLegalRequired: () => getLegalConfig().required,
  getLegalStatus: getLegalStatusForUser,
};

// Requires a signed-in user (or an internal request). When `enforceLegal` is
// on and the user has documents pending acceptance, answers 403.
export const createAuthGuard =
  (enforceLegal: boolean, deps: AuthDeps = defaultDeps) =>
  async (req: Request, res: Response, next: NextFunction) => {
    if (req.isInternalRequest) {
      return next();
    }
    if (!req.session) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    if (enforceLegal && deps.isLegalRequired()) {
      let status: LegalStatus;
      try {
        status = await deps.getLegalStatus(req.session.user.id);
      } catch {
        return res.status(500).json({ error: "Unable to check acceptance" });
      }

      if (!status.upToDate) {
        return res.status(403).json({
          code: LEGAL_REACCEPTANCE_REQUIRED,
          error: "The current Terms and Privacy Policy must be accepted",
          pending: status.pending,
        });
      }
    }

    next();
  };

export const auth = createAuthGuard(true);

// For the routes a user must reach to accept the pending documents.
export const authWithoutLegal = createAuthGuard(false);
