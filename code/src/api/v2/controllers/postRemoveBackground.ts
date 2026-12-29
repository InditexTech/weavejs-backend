// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { Request, Response } from "express";
import { buffer } from "node:stream/consumers";
import {
  ImageJobPayload,
  readValidatedImagePayload,
  respondImageJobError,
} from "../../../images/http.js";
import { ImagesPersistenceHandler } from "../../../images/persistence.js";
import { validateImageBufferOrThrow } from "../../../images/validate.js";
import { getImage } from "../../../database/controllers/image.js";
import { getServiceConfig } from "@/config/config.js";
import { getJobHandler } from "../../../workloads/workloads.js";
import { JOB_HANDLERS } from "../../../workloads/constants.js";
import { RemoveImageBackgroundJob } from "../../../workloads/jobs/remove-image-background/job.js";

// Responds with the error and returns null when the image cannot be used.
const readStoredImagePayload = async (
  persistenceHandler: ImagesPersistenceHandler,
  roomId: string,
  imageId: string,
  res: Response,
): Promise<ImageJobPayload | null> => {
  try {
    const record = await getImage({ roomId, imageId });
    const stored =
      record?.status === "completed"
        ? await persistenceHandler.fetch(`${roomId}/${imageId}`)
        : null;
    const body = stored?.response?.readableStreamBody;

    if (!record || !body) {
      res.status(404).json({ status: "KO", message: "Image doesn't exists" });
      return null;
    }

    const data = await buffer(body);
    await validateImageBufferOrThrow(data);

    return {
      dataBase64: data.toString("base64"),
      contentType: record.mimeType,
    };
  } catch (ex) {
    respondImageJobError(
      res,
      ex,
      "remove-background-controller",
      "reading the image",
    );
    return null;
  }
};

export const postRemoveBackgroundController = () => {
  const persistenceHandler = new ImagesPersistenceHandler(getServiceConfig());

  return async (req: Request, res: Response): Promise<void> => {
    const roomId = req.params.roomId as string;
    const imageId = req.params.imageId as string;

    const userId = req.session!.user.id;
    const clientId: string = (req.headers["x-weave-client-id"] as string) ?? "";

    if (!clientId || !roomId || !imageId) {
      res.status(400).json({
        status: "KO",
        message: "Missing required fields",
      });
      return;
    }

    const image =
      req.body?.image === undefined
        ? await readStoredImagePayload(persistenceHandler, roomId, imageId, res)
        : await readValidatedImagePayload(req.body, res);
    if (!image) {
      return;
    }

    try {
      const jobHandler = getJobHandler<RemoveImageBackgroundJob>(
        JOB_HANDLERS.REMOVE_IMAGE_BACKGROUND,
      );

      const id = await jobHandler.startRemoveImageBackgroundJob(
        clientId,
        roomId,
        userId,
        imageId,
        image,
      );

      if (id) {
        res.status(200).json({
          status: "Image background removal job created OK",
          jobId: id,
        });
      } else {
        res.status(500).json({
          status: "KO",
          message: "Error creating image background removal job",
        });
      }
    } catch (ex) {
      respondImageJobError(
        res,
        ex,
        "remove-background-controller",
        "creating image background removal job",
      );
    }
  };
};
