// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { Request, Response } from "express";
import { validateAccepted } from "@/lib/legal/validation.js";
import { defaultDeps } from "./legalDeps.js";
import type { LegalControllerDeps } from "./legalDeps.js";

export const postLegalAcceptanceController =
  (deps: LegalControllerDeps = defaultDeps) =>
  async (req: Request, res: Response): Promise<void> => {
    const config = deps.getConfig();

    if (!config.required) {
      res.status(404).json({
        status: "KO",
        code: "LEGAL_ACCEPTANCE_DISABLED",
        message: "Acceptance of the legal documents is not enabled",
      });
      return;
    }

    const userId = req.session!.user.id;

    try {
      const before = await deps.getStatus(userId);

      const result = validateAccepted(
        config,
        (req.body as { accepted?: unknown } | undefined)?.accepted,
        before.pending.map((document) => document.slug),
      );

      if (!result.ok) {
        res
          .status(400)
          .json({ status: "KO", code: result.code, message: result.message });
        return;
      }

      await deps.saveReaccepted(
        userId,
        result.documents.map((document) => ({
          documentSlug: document.slug,
          documentVersion: document.version,
        })),
      );

      res.status(200).json(await deps.getStatus(userId));
    } catch (error) {
      deps.logError("Unable to record the acceptance", error);
      res.status(500).json({ status: "KO", message: "Internal server error" });
    }
  };
