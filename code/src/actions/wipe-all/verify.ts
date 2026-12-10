// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import type { BlobCounts } from "./blobs.js";

// Anything that is still not empty after the wipe.
export const findLeftovers = (
  tables: Record<string, number>,
  blobs: BlobCounts,
): string[] => [
  ...Object.entries(tables)
    .filter(([, count]) => count > 0)
    .map(([name, count]) => `${name}: ${count} rows`),
  ...Object.entries(blobs)
    .filter(([, count]) => (count ?? 0) > 0)
    .map(([name, count]) => `${name}: ${count} blobs`),
];
