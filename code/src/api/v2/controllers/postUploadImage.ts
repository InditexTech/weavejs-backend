// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { Request, Response } from "express";
import {
  InvalidImageError,
  validateImageBufferOrThrow,
} from "../../../images/validate.js";
import { ImagesPersistenceHandler } from "../../../images/persistence.js";
import { createImage, getImage } from "../../../database/controllers/image.js";
import { ImageModel } from "../../../database/models/image.js";
import { broadcastToRoom } from "../../../comm-bus/comm-bus.js";
import { getServiceConfig } from "@/config/config.js";
// import { sleep } from "@/utils.js";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const postUploadImageController = () => {
  const config = getServiceConfig();
  const persistenceHandler = new ImagesPersistenceHandler(config);

  return async (req: Request, res: Response): Promise<void> => {
    const file = req.file;

    const roomId = req.params.roomId as string;
    const imageId = req.body.imageId as string;

    if (!imageId || !UUID_REGEX.test(imageId)) {
      res
        .status(400)
        .json({ status: "KO", message: "imageId must be a valid UUID" });
      return;
    }

    const rawParentImageId = req.body.parentImageId as string | undefined;
    let parentImageId: string | null = null;

    if (rawParentImageId !== undefined) {
      if (
        typeof rawParentImageId !== "string" ||
        !UUID_REGEX.test(rawParentImageId)
      ) {
        res.status(400).json({
          status: "KO",
          message: "parentImageId must be a valid UUID",
        });
        return;
      }

      let parent: ImageModel | null;
      try {
        parent = await getImage({ roomId, imageId: rawParentImageId });
      } catch {
        res.status(500).json({ status: "KO", message: "Error creating image" });
        return;
      }

      if (!parent) {
        res.status(400).json({
          status: "KO",
          message: "parentImageId must be an image of this room",
        });
        return;
      }

      parentImageId = parent.parentImageId ?? parent.imageId;
    }

    const mimeType = file?.mimetype ?? "application/octet-stream";
    const data = file?.buffer ?? new Uint8Array();

    const fileName = `${roomId}/${imageId}`;

    if (await persistenceHandler.exists(fileName)) {
      res.status(500).json({ status: "KO", message: "Image already exists" });
      return;
    }

    let dimensions: { width: number; height: number } | undefined;
    if (file) {
      try {
        dimensions = await validateImageBufferOrThrow(file.buffer);
      } catch (ex) {
        if (ex instanceof InvalidImageError) {
          res.status(400).json({ status: "KO", message: ex.message });
          return;
        }
        res.status(500).json({ status: "KO", message: "Error creating image" });
        return;
      }
    }

    try {
      if (file && dimensions) {
        await persistenceHandler.persist(
          fileName,
          { size: file.size, mimeType },
          data,
        );

        // await sleep(15000);

        console.log("Image persisted successfully:", fileName);

        const imageModel = await createImage({
          roomId,
          imageId,
          operation: parentImageId ? "image-adjustment" : "uploaded",
          status: "completed",
          mimeType: mimeType,
          fileName,
          width: dimensions.width,
          height: dimensions.height,
          aspectRatio: dimensions.width / dimensions.height,
          jobId: null,
          removalJobId: null,
          removalStatus: null,
          parentImageId,
        });

        broadcastToRoom(roomId, {
          jobId: null,
          type: "addImage",
          status: "failed",
        });

        const imageJson: ImageModel = imageModel.toJSON();

        res.status(201).json({ status: "Image created OK", image: imageJson });
      } else {
        res.status(500).json({ status: "KO", message: "Error creating image" });
      }
    } catch {
      res.status(500).json({ status: "KO", message: "Error creating image" });
    }
  };
};
