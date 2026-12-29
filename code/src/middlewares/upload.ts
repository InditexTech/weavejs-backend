// SPDX-FileCopyrightText: 2026 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import type { NextFunction, Request, RequestHandler, Response } from "express";
import multer from "multer";

// Files are buffered in memory, so every part of the request has to be bounded,
// not only the file: multer accepts any number of text fields by default.
export const UPLOAD_LIMITS = {
  fileSize: 100 * 1024 * 1024,
  files: 1,
  fields: 5,
  parts: 6,
  fieldSize: 4 * 1024,
};

const TOO_LARGE_CODES = new Set([
  "LIMIT_FILE_SIZE",
  "LIMIT_FILE_COUNT",
  "LIMIT_FIELD_COUNT",
  "LIMIT_FIELD_VALUE",
  "LIMIT_PART_COUNT",
]);

export function uploadSingleFile(fieldName: string): RequestHandler {
  const upload = multer({ limits: UPLOAD_LIMITS }).single(fieldName);

  return (req: Request, res: Response, next: NextFunction) => {
    upload(req, res, (error: unknown) => {
      if (error instanceof multer.MulterError) {
        res
          .status(TOO_LARGE_CODES.has(error.code) ? 413 : 400)
          .json({ status: "KO", message: error.message });
        return;
      }

      next(error);
    });
  };
}
