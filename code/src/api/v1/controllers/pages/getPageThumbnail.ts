// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { getServiceConfig } from "@/config/config.js";
import { ImagesPersistenceHandler } from "@/images/persistence.js";
import { Request, Response } from "express";
import { serveThumbnail } from "../serveThumbnail.js";

export const getPageThumbnailController = () => {
  const config = getServiceConfig();
  const persistenceHandler = new ImagesPersistenceHandler(
    config,
    "pages-thumbnails",
  );

  return async (req: Request, res: Response): Promise<void> => {
    const roomId = req.params.roomId;
    const pageId = req.params.pageId;

    const fileName = `${roomId}/${pageId}`;

    await serveThumbnail(persistenceHandler, fileName, "Page", req, res);
  };
};
