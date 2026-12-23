// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

// Needs a PostgreSQL where all migrations were applied, and is skipped unless
// RETENTION_TEST_DATABASE_URL is set.

import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { acquireIntegrationLock } from "../../actions/room-retention/integrationLock.ts";
import {
  USER_TABLES_DELETED,
  USER_TABLES_LEFT,
  USER_TABLES_RETAINED,
} from "./tables.ts";

const url = process.env.RETENTION_TEST_DATABASE_URL;
const skip = url ? false : "RETENTION_TEST_DATABASE_URL is not set";

let pool: Pool;
let releaseLock: (() => Promise<void>) | undefined;

before(async () => {
  if (!url) return;
  releaseLock = await acquireIntegrationLock(url);
  pool = new Pool({ connectionString: url, max: 2 });
});

after(async () => {
  if (!url) return;
  await pool.end();
  await releaseLock?.();
});

test(
  "every table with a userId column is classified for account deletion",
  { skip },
  async () => {
    const { rows } = await pool.query<{ table_name: string }>(
      `SELECT DISTINCT table_name
         FROM information_schema.columns
        WHERE table_schema = 'public' AND column_name = 'userId'`,
    );

    const classified = new Set([
      ...USER_TABLES_DELETED,
      ...USER_TABLES_LEFT,
      ...USER_TABLES_RETAINED,
    ]);
    const unclassified = rows
      .map((row) => row.table_name)
      .filter((name) => !classified.has(name));

    assert.deepEqual(
      unclassified,
      [],
      `classify these tables in src/lib/account-deletion/tables.ts: ${unclassified.join(", ")}`,
    );
  },
);

test(
  "the classification lists no table that does not exist",
  { skip },
  async () => {
    const { rows } = await pool.query<{ table_name: string }>(
      `SELECT DISTINCT table_name
       FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name = 'userId'`,
    );
    const existing = new Set(rows.map((row) => row.table_name));

    for (const name of [
      ...USER_TABLES_DELETED,
      ...USER_TABLES_LEFT,
      ...USER_TABLES_RETAINED,
    ]) {
      assert.ok(existing.has(name), `${name} has no userId column any more`);
    }
  },
);
