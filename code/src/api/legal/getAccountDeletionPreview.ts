// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { Request, Response } from "express";
import { listOwnedRooms } from "@/database/controllers/room.js";
import { getLogger } from "@/logger/logger.js";

export type AccountDeletionPreviewDeps = {
  listOwnedRooms: (
    userId: string,
  ) => Promise<{ roomId: string; name: string }[]>;
  logError: (message: string, error: unknown) => void;
};

const defaultDeps: AccountDeletionPreviewDeps = {
  listOwnedRooms,
  logError: (message, error) =>
    getLogger()
      .child({ module: "account-deletion" })
      .error({ err: error }, message),
};

// What deleting the account would delete: the rooms the user owns, of any
// status. It only reads.
export const getAccountDeletionPreviewController =
  (deps: AccountDeletionPreviewDeps = defaultDeps) =>
  async (req: Request, res: Response): Promise<void> => {
    try {
      const rooms = await deps.listOwnedRooms(req.session!.user.id);
      res.status(200).json({ count: rooms.length, rooms });
    } catch (error) {
      deps.logError("Unable to read the account deletion preview", error);
      res.status(500).json({ status: "KO", message: "Internal server error" });
    }
  };
