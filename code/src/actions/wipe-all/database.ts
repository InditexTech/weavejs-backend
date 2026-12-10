// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import type {
  Queryable,
  TransactionalPool,
} from "../room-retention/database.js";
import {
  classifyTables,
  type Classification,
  tableKey,
  type TableRef,
  WATCHED_SCHEMAS,
} from "./plan.js";
import { countJobsByState } from "./queues.js";

const quote = (identifier: string): string =>
  `"${identifier.replaceAll('"', '""')}"`;

const qualified = (table: TableRef): string =>
  `${quote(table.schema)}.${quote(table.name)}`;

// Ordinary and partitioned tables of the watched schemas. Partitions are left
// out: pg-boss keeps one per queue and they follow their parent.
export const listTables = async (db: Queryable): Promise<TableRef[]> => {
  const { rows } = await db.query<{ schema: string; name: string }>(
    `SELECT n.nspname AS schema, c.relname AS name
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind IN ('r', 'p')
        AND NOT c.relispartition
        AND n.nspname = ANY($1)
      ORDER BY n.nspname, c.relname`,
    [[...WATCHED_SCHEMAS]],
  );
  return rows;
};

export const classifyDatabase = async (
  db: Queryable,
): Promise<Classification> => classifyTables(await listTables(db));

export const countRows = async (
  db: Queryable,
  tables: readonly TableRef[],
): Promise<Record<string, number>> => {
  const counts: Record<string, number> = {};
  for (const table of tables) {
    const { rows } = await db.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM ${qualified(table)}`,
    );
    counts[tableKey(table)] = Number(rows[0]?.count ?? 0);
  }
  return counts;
};

// One TRUNCATE for all tables, in a single transaction. There is no CASCADE
// on purpose: a table outside the list that references one inside makes the
// statement fail and roll back, instead of being emptied silently.
export const wipeTables = async (
  pool: TransactionalPool,
  tables: readonly TableRef[],
): Promise<void> => {
  if (tables.length === 0) {
    return;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout = '30s'");
    await client.query(`TRUNCATE ${tables.map(qualified).join(", ")}`);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};

export const RECENT_SESSION_MINUTES = 15;

export type Activity = { activeJobs: number; recentSessions: number };

// Signs that the application is still running against the database.
export const detectActivity = async (
  db: Queryable,
  jobsByState: Record<string, number>,
): Promise<Activity> => {
  const exists = await db.query<{ present: boolean }>(
    `SELECT to_regclass('auth.session') IS NOT NULL AS present`,
  );
  let recentSessions = 0;
  if (exists.rows[0]?.present) {
    const { rows } = await db.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM auth."session"
        WHERE "updatedAt" > now() - make_interval(mins => $1)`,
      [RECENT_SESSION_MINUTES],
    );
    recentSessions = Number(rows[0]?.count ?? 0);
  }
  return { activeJobs: jobsByState.active ?? 0, recentSessions };
};

export interface WipeDb {
  classify: () => Promise<Classification>;
  count: (tables: readonly TableRef[]) => Promise<Record<string, number>>;
  jobsByState: () => Promise<Record<string, number>>;
  activity: () => Promise<Activity>;
  wipe: (tables: readonly TableRef[]) => Promise<void>;
}

export const createWipeDb = (pool: TransactionalPool): WipeDb => ({
  classify: () => classifyDatabase(pool),
  count: (tables) => countRows(pool, tables),
  jobsByState: () => countJobsByState(pool),
  activity: async () => detectActivity(pool, await countJobsByState(pool)),
  wipe: (tables) => wipeTables(pool, tables),
});
