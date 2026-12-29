// SPDX-FileCopyrightText: 2026 2026 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

/** The type of an uploaded thumbnail, read from its first bytes. */
export const thumbnailType = (content: Buffer): string => {
  // a request without a body is parsed as an empty object
  if (!Buffer.isBuffer(content)) return "image/png";
  if (content.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return "image/jpeg";
  }
  if (content.subarray(8, 12).toString("latin1") === "WEBP") {
    return "image/webp";
  }
  return "image/png";
};
