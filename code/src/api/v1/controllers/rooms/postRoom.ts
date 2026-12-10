// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { getNoticeConfig } from "@/config/notice.js";
import { createNoticeAcceptance } from "@/database/controllers/notice-acceptance.js";
import { createRoomUser } from "@/database/controllers/room-user.js";
import { createRoom, getRoom } from "@/database/controllers/room.js";
import { getDatabaseInstance } from "@/database/database.js";
import { Request, Response } from "express";
import { v4 as uuidv4 } from "uuid";
import { checkNoticeAcceptance } from "./noticeAcceptance.js";

export const postRoomController = () => {
  return async (req: Request, res: Response): Promise<void> => {
    const { roomId, name, kind, status } = req.body;

    const notice = checkNoticeAcceptance(req.body, getNoticeConfig());
    if (!notice.ok) {
      res
        .status(400)
        .json({ status: "KO", code: notice.code, message: notice.message });
      return;
    }

    const roomObj = await getRoom({
      roomId,
    });

    if (roomObj) {
      res.status(409).json({ status: "KO", message: "Room already exists" });
      return;
    }

    try {
      const result = await getDatabaseInstance().transaction(
        async (transaction) => {
          const room = await createRoom(
            {
              roomId,
              status,
              name,
              kind,
            },
            { transaction },
          );

          const roomUser = await createRoomUser(
            {
              roomId,
              userId: req.session.user.id,
              role: "owner",
            },
            { transaction },
          );

          if (notice.noticeVersion) {
            await createNoticeAcceptance(
              {
                id: uuidv4(),
                userId: req.session.user.id,
                roomId,
                action: "create",
                noticeVersion: notice.noticeVersion,
              },
              { transaction },
            );
          }

          return { room, roomUser };
        },
      );

      res.status(201).json(result);
    } catch (error) {
      console.error("Transaction error:", error);
      res.status(500).json({ status: "KO", message: "Error creating room" });
      return;
    }
  };
};
