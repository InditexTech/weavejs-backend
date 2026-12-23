// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import type { Queryable } from "../room-retention/database.js";

// Jobs per state, for reporting. The pg-boss tables are emptied by the
// database wipe, in the same transaction as the other tables.
export const countJobsByState = async (
  db: Queryable,
): Promise<Record<string, number>> => {
  const exists = await db.query<{ present: boolean }>(
    `SELECT to_regclass('pgboss.job') IS NOT NULL AS present`,
  );
  if (!exists.rows[0]?.present) {
    return {};
  }

  const { rows } = await db.query<{ state: string; count: string }>(
    `SELECT state::text AS state, count(*)::text AS count
       FROM pgboss.job GROUP BY state`,
  );
  return Object.fromEntries(rows.map((r) => [r.state, Number(r.count)]));
};
