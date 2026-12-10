// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { Request, Response } from "express";
import { v4 as uuidv4 } from "uuid";
import { getNoticeConfig } from "@/config/notice.js";
import { createNoticeAcceptance } from "@/database/controllers/notice-acceptance.js";
import { checkNoticeAcceptance } from "./noticeAcceptance.js";
import { getRoom } from "@/database/controllers/room.js";
import { getDatabaseInstance } from "@/database/database.js";
import {
  createRoomUser,
  getRoomUser,
} from "@/database/controllers/room-user.js";
import { getRoomAccess } from "@/database/controllers/room-access.js";

export const putRoomAccessController = () => {
  return async (req: Request, res: Response): Promise<void> => {
    const accessId = req.params.accessId as string;

    const { accessCode } = req.body;

    const notice = checkNoticeAcceptance(req.body, getNoticeConfig());
    if (!notice.ok) {
      res
        .status(400)
        .json({ status: "KO", code: notice.code, message: notice.message });
      return;
    }

    const roomAccessObj = await getRoomAccess({
      id: accessId,
    });

    if (!roomAccessObj) {
      res.status(404).json({
        status: "KO",
        message: "Invalid room access id",
      });
      return;
    }

    if (roomAccessObj.code !== accessCode) {
      res.status(403).json({
        status: "KO",
        message: "Invalid room access code",
      });
      return;
    }

    if (new Date() > new Date(roomAccessObj.validUntilUTC)) {
      res.status(403).json({
        status: "KO",
        message: "Room access link has expired",
      });
      return;
    }

    const roomObj = await getRoom({
      roomId: roomAccessObj.roomId,
    });

    if (!roomObj) {
      res.status(404).json({
        status: "KO",
        message: "Room not found",
      });
      return;
    }

    const roomUserObj = await getRoomUser({
      roomId: roomAccessObj.roomId,
      userId: req.session.user.id,
    });

    if (roomUserObj) {
      res.status(200).json(roomUserObj);
      return;
    }

    try {
      const created = await getDatabaseInstance().transaction(
        async (transaction) => {
          const roomUserObj = await createRoomUser(
            {
              roomId: roomAccessObj.roomId,
              userId: req.session.user.id,
              role: "user",
            },
            { transaction },
          );

          if (notice.noticeVersion) {
            await createNoticeAcceptance(
              {
                id: uuidv4(),
                userId: req.session.user.id,
                roomId: roomAccessObj.roomId,
                action: "join",
                noticeVersion: notice.noticeVersion,
              },
              { transaction },
            );
          }

          return roomUserObj;
        },
      );

      res.status(200).json(created);
    } catch (error) {
      console.error("Transaction error:", error);
      res.status(500).json({ status: "KO", message: "Error joining room" });
      return;
    }
  };
};
