// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

// Runs against a real PostgreSQL where all migrations were applied. It is
// skipped unless WIPE_TEST_DATABASE_URL is set, for example:
//
//   WIPE_TEST_DATABASE_URL=postgres://postgres:pw@localhost:54329/weave_test \
//     npx tsx --test src/actions/wipe-all/database.integration.test.ts
//
// The database name must end in _test because every table is emptied.

import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import PgBoss from "pg-boss";
import { acquireIntegrationLock } from "../room-retention/integrationLock.ts";
import { classifyDatabase, countRows, wipeTables } from "./database.ts";
import { countJobsByState } from "./queues.ts";
import { tableKey } from "./plan.ts";

const url = process.env.WIPE_TEST_DATABASE_URL;
const skip = !url
  ? "WIPE_TEST_DATABASE_URL is not set"
  : !/_test$/.test(new URL(url).pathname.slice(1))
    ? "WIPE_TEST_DATABASE_URL must point to a database whose name ends in _test"
    : false;

let pool: Pool;
let boss: PgBoss;
let release: () => Promise<void>;

before(async () => {
  if (skip) return;
  release = await acquireIntegrationLock(url!);
  pool = new Pool({ connectionString: url, max: 2 });
  boss = new PgBoss({ connectionString: url!, migrate: true });
  await boss.start();
  await boss.createQueue("wipe-test");
});

after(async () => {
  if (skip) return;
  await pool.query(`DROP TABLE IF EXISTS public.wipe_test_ref`);
  await pool.query(`DROP TABLE IF EXISTS public.wipe_test_unlisted`);
  await boss.stop({ graceful: false });
  await pool.end();
  await release();
});

const seed = async () => {
  await pool.query(
    `INSERT INTO auth."user" (id, name, email) VALUES ('wipe-u', 'n', 'wipe@example.com')`,
  );
  await pool.query(
    `INSERT INTO auth."session" (id, "userId", token, "expiresAt")
     VALUES ('wipe-s', 'wipe-u', 'tok', now() + interval '1 day')`,
  );
  await pool.query(
    `INSERT INTO weavejs_room ("roomId", name, kind, status, "createdAt", "updatedAt")
     VALUES ('wipe-r', 'r', 'room', 'active', now(), now())`,
  );
  await pool.query(
    `INSERT INTO weavejs_page ("pageId", "roomId", name, position, status)
     VALUES ('wipe-p', 'wipe-r', 'p', 1, 'active')`,
  );
  await pool.query(
    `INSERT INTO weavejs_room_user ("roomId", "userId", role) VALUES ('wipe-r', 'wipe-u', 'owner')`,
  );
  await boss.send("wipe-test", { a: 1 });
};

const dataTables = async () => {
  const { wipe } = await classifyDatabase(pool);
  return wipe;
};

test("wipes every table in scope and keeps the rest", { skip }, async () => {
  await seed();
  const { wipe, kept, unlisted } = await classifyDatabase(pool);
  assert.deepEqual(unlisted, []);

  const before = await countRows(pool, wipe);
  assert.ok(before["auth.user"] >= 1);
  assert.ok(before["pgboss.job"] >= 1);
  assert.ok(((await countJobsByState(pool)).created ?? 0) >= 1);
  const keptBefore = await countRows(pool, kept);
  assert.ok(keptBefore["public.SequelizeMeta"] > 0);

  await wipeTables(pool, wipe);

  const after = await countRows(pool, wipe);
  assert.ok(
    Object.values(after).every((count) => count === 0),
    JSON.stringify(after),
  );
  assert.deepEqual(await countJobsByState(pool), {});
  assert.deepEqual(await countRows(pool, kept), keptBefore);
  assert.equal((await dataTables()).length, wipe.length);
});

test("a failure rolls everything back", { skip }, async () => {
  await seed();
  // A table outside the list that references a table in it makes TRUNCATE
  // fail, because there is no CASCADE.
  await pool.query(
    `CREATE TABLE public.wipe_test_ref (id text REFERENCES auth."user"(id))`,
  );
  const tables = (await classifyDatabase(pool)).wipe;
  const before = await countRows(pool, tables);

  await assert.rejects(() => wipeTables(pool, tables), /foreign key|truncate/i);

  assert.deepEqual(await countRows(pool, tables), before);
  await pool.query(`DROP TABLE public.wipe_test_ref`);
  await wipeTables(pool, tables);
});

test("an unlisted table is reported", { skip }, async () => {
  await pool.query(`CREATE TABLE public.wipe_test_unlisted (id int)`);
  const { unlisted } = await classifyDatabase(pool);
  assert.deepEqual(unlisted.map(tableKey), ["public.wipe_test_unlisted"]);
  await pool.query(`DROP TABLE public.wipe_test_unlisted`);
});

test("absent tables do not break the wipe", { skip }, async () => {
  const { missing, wipe } = await classifyDatabase(pool);
  // weavejs_notice_acceptance was dropped by a migration.
  assert.ok(missing.some((t) => t.name === "weavejs_notice_acceptance"));
  await assert.doesNotReject(() => wipeTables(pool, wipe));
});
