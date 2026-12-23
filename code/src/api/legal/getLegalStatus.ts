// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { Request, Response } from "express";
import type { LegalStatus } from "@/lib/legal/status.js";
import { defaultDeps } from "./legalDeps.js";
import type { LegalControllerDeps } from "./legalDeps.js";

const UP_TO_DATE: LegalStatus = { upToDate: true, pending: [] };

export const getLegalStatusController =
  (deps: LegalControllerDeps = defaultDeps) =>
  async (req: Request, res: Response): Promise<void> => {
    if (!deps.getConfig().required) {
      res.status(200).json(UP_TO_DATE);
      return;
    }

    try {
      res.status(200).json(await deps.getStatus(req.session!.user.id));
    } catch (error) {
      deps.logError("Unable to read the acceptance status", error);
      res.status(500).json({ status: "KO", message: "Internal server error" });
    }
  };
