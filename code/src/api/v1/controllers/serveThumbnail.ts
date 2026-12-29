// SPDX-FileCopyrightText: 2026 2026 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { pipeline } from "node:stream/promises";
import { Request, Response } from "express";
import { ImagesPersistenceHandler } from "@/images/persistence.js";

/**
 * A thumbnail keeps its URL while its content changes, so the browser may store
 * it but has to ask every time; an unchanged one costs only a 304.
 */
export const serveThumbnail = async (
  persistenceHandler: ImagesPersistenceHandler,
  fileName: string,
  label: "Room" | "Page",
  req: Request,
  res: Response,
): Promise<void> => {
  const properties = await persistenceHandler.properties(fileName);

  if (!properties) {
    res
      .status(404)
      .json({ status: "KO", message: `${label} thumbnail doesn't exists` });
    return;
  }

  res.set("Cache-Control", "private, no-cache");
  res.set("ETag", properties.etag);

  if (req.headers["if-none-match"] === properties.etag) {
    res.status(304).end();
    return;
  }

  const { response } = await persistenceHandler.fetch(fileName);

  if (!response?.readableStreamBody) {
    res.status(500).json({
      status: "KO",
      message: `Error downloading ${label.toLowerCase()} thumbnail`,
    });
    return;
  }

  res.setHeader("Content-Type", properties.contentType);

  try {
    // Pipe the blob stream directly to the response (no buffering in memory)
    await pipeline(response.readableStreamBody, res);
  } catch {
    if (!res.headersSent) {
      res.status(500).json({
        status: "KO",
        message: `Download ${label.toLowerCase()} thumbnail failed`,
      });
    }
  }
};
