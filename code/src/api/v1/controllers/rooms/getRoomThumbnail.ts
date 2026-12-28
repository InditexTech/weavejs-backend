// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { getServiceConfig } from "@/config/config.js";
import { ImagesPersistenceHandler } from "@/images/persistence.js";
import { Request, Response } from "express";
import { serveThumbnail } from "../serveThumbnail.js";

export const getRoomThumbnailController = () => {
  const config = getServiceConfig();
  const persistenceHandler = new ImagesPersistenceHandler(
    config,
    "rooms-thumbnails",
  );

  return async (req: Request, res: Response): Promise<void> => {
    const roomId = req.params.roomId;

    const fileName = `${roomId}`;

    await serveThumbnail(persistenceHandler, fileName, "Room", req, res);
  };
};
