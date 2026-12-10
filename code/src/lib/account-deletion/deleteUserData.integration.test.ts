// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

// Needs a PostgreSQL where all migrations were applied, and is skipped unless
// RETENTION_TEST_DATABASE_URL is set. Every fixture uses a unique prefix and
// is removed afterwards.

import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { acquireIntegrationLock } from "../../actions/room-retention/integrationLock.ts";
import type { TransactionalPool } from "../../actions/room-retention/database.ts";
import { KNOWN_ROOM_TABLES } from "../../actions/room-retention/tables.ts";
import { deleteUserData, OwnedRoomLockedError } from "./deleteUserData.ts";

const url = process.env.RETENTION_TEST_DATABASE_URL;
const skip = url ? false : "RETENTION_TEST_DATABASE_URL is not set";

const prefix = `ad${randomUUID().slice(0, 8)}-`;
const id = (name: string) => `${prefix}${name}`;

let pool: Pool;
let releaseLock: (() => Promise<void>) | undefined;

const insertRoom = (name: string, status = "active") =>
  pool.query(
    `INSERT INTO weavejs_room ("roomId", name, kind, status, "createdAt", "updatedAt")
     VALUES ($1, $1, 'room', $2, now(), now())`,
    [id(name), status],
  );

const insertMember = (room: string, user: string, role: string) =>
  pool.query(
    `INSERT INTO weavejs_room_user ("roomId", "userId", role) VALUES ($1, $2, $3)`,
    [id(room), id(user), role],
  );

const insertPage = (room: string, page: string) =>
  pool.query(
    `INSERT INTO weavejs_page ("pageId", "roomId", name, position, status)
     VALUES ($1, $2, $1, 1, 'active')`,
    [id(page), id(room)],
  );

const insertThread = async (room: string, thread: string, user: string) => {
  await pool.query(
    `INSERT INTO weavejs_thread ("threadId", "userId", "roomId", "userMetadata", x, y, status)
     VALUES ($1, $2, $3, '{}', 0, 0, 'active')`,
    [id(thread), id(user), id(room)],
  );
  await pool.query(
    `INSERT INTO weavejs_thread_answer ("answerId", "threadId", "userId", "userMetadata", content)
     VALUES ($1, $2, $3, '{}', 'hi')`,
    [id(`${thread}-answer`), id(thread), id(user)],
  );
};

const insertEverything = async (room: string, user: string) => {
  await insertPage(room, `${room}-page`);
  await pool.query(
    `INSERT INTO weavejs_task ("jobId", "roomId", "userId", type, status, metadata)
     VALUES ($1, $2, $3, 'presentationMode', 'completed', $4)`,
    [
      id(`${room}-job`),
      id(room),
      id(user),
      JSON.stringify({ presentationModeId: id(`${room}-presentation`) }),
    ],
  );
  await pool.query(
    `INSERT INTO weavejs_image ("roomId", "imageId", operation, status, "jobId")
     VALUES ($1, $2, 'upload', 'completed', $3)`,
    [id(room), id(`${room}-image`), id(`${room}-job`)],
  );
  await insertThread(room, `${room}-thread`, user);
  await pool.query(
    `INSERT INTO weavejs_connection ("connectionId", "roomId", status)
     VALUES ($1, $2, 'active')`,
    [id(`${room}-connection`), id(room)],
  );
};

const insertAccess = (room: string, user: string) =>
  pool.query(
    `INSERT INTO weavejs_room_access (id, "roomId", "userId", code, "validUntilUTC")
     VALUES ($1, $2, $3, 'c', now())`,
    [id(`${room}-${user}-access`), id(room), id(user)],
  );

const count = async (sql: string, params: unknown[]): Promise<number> => {
  const { rows } = await pool.query(sql, params);
  return rows[0].total;
};

const rowsReferencing = async (room: string): Promise<number> => {
  let total = 0;
  for (const table of KNOWN_ROOM_TABLES) {
    total += await count(
      `SELECT count(*)::int AS total FROM ${table} WHERE "roomId" = $1`,
      [id(room)],
    );
  }
  return total;
};

const db = () => pool as unknown as TransactionalPool;

const cleanup = async () => {
  for (const table of [
    "weavejs_image",
    "weavejs_template",
    "weavejs_thread",
    "weavejs_connection",
    "weavejs_task",
    "weavejs_room",
  ]) {
    await pool.query(`DELETE FROM ${table} WHERE "roomId" LIKE $1`, [
      `${prefix}%`,
    ]);
  }
  await pool.query(
    `DELETE FROM weavejs_legal_acceptance WHERE "userId" LIKE $1`,
    [`${prefix}%`],
  );
};

before(async () => {
  if (!url) return;
  releaseLock = await acquireIntegrationLock(url);
  pool = new Pool({ connectionString: url, max: 4 });
});

after(async () => {
  if (!url) return;
  await cleanup();
  await pool.end();
  await releaseLock?.();
});

test("owned rooms are deleted whatever their status", { skip }, async () => {
  await insertRoom("own-recent");
  await insertRoom("own-archived", "archived");
  await insertMember("own-recent", "u1", "owner");
  await insertMember("own-archived", "u1", "owner");
  await insertEverything("own-recent", "u1");
  await insertEverything("own-archived", "u1");
  await insertAccess("own-recent", "u1");

  const result = await deleteUserData(db(), id("u1"));

  assert.equal(await rowsReferencing("own-recent"), 0);
  assert.equal(await rowsReferencing("own-archived"), 0);
  assert.deepEqual(result.owners.roomIds.sort(), [
    id("own-archived"),
    id("own-recent"),
  ]);
  assert.deepEqual(result.owners.pageIds.sort(), [
    id("own-archived-page"),
    id("own-recent-page"),
  ]);
  assert.deepEqual(result.owners.presentationModeIds.sort(), [
    id("own-archived-presentation"),
    id("own-recent-presentation"),
  ]);
  assert.equal(result.roomsDeleted, 2);
});

test(
  "memberships in rooms of others are removed and the room stays",
  { skip },
  async () => {
    await insertRoom("joined");
    await insertMember("joined", "owner2", "owner");
    await insertMember("joined", "u2", "user");
    await insertAccess("joined", "u2");
    await insertAccess("joined", "owner2");

    const result = await deleteUserData(db(), id("u2"));

    assert.equal(
      await count(
        `SELECT count(*)::int AS total FROM weavejs_room WHERE "roomId" = $1`,
        [id("joined")],
      ),
      1,
    );
    assert.equal(
      await count(
        `SELECT count(*)::int AS total FROM weavejs_room_user WHERE "userId" = $1`,
        [id("u2")],
      ),
      0,
    );
    assert.equal(
      await count(
        `SELECT count(*)::int AS total FROM weavejs_room_access WHERE "userId" = $1`,
        [id("u2")],
      ),
      0,
    );
    assert.equal(
      await count(
        `SELECT count(*)::int AS total FROM weavejs_room_user WHERE "userId" = $1`,
        [id("owner2")],
      ),
      1,
    );
    assert.equal(result.membershipsRemoved, 2);
    assert.equal(result.roomsDeleted, 0);
  },
);

test(
  "authored content in rooms of others and legal rows are left untouched",
  { skip },
  async () => {
    await insertRoom("others");
    await insertMember("others", "owner3", "owner");
    await insertMember("others", "u3", "user");
    await insertThread("others", "others-thread", "u3");
    await pool.query(
      `INSERT INTO weavejs_task ("jobId", "roomId", "userId", type, status, metadata)
       VALUES ($1, $2, $3, 'upload', 'completed', '{}')`,
      [id("others-job"), id("others"), id("u3")],
    );
    await pool.query(
      `INSERT INTO weavejs_legal_acceptance (id, "userId", "documentSlug", "documentVersion", action)
       VALUES ($1, $2, 'terms', '1', 'accept')`,
      [randomUUID(), id("u3")],
    );

    await deleteUserData(db(), id("u3"));

    assert.equal(
      await count(
        `SELECT count(*)::int AS total FROM weavejs_thread WHERE "userId" = $1`,
        [id("u3")],
      ),
      1,
    );
    assert.equal(
      await count(
        `SELECT count(*)::int AS total FROM weavejs_thread_answer WHERE "userId" = $1`,
        [id("u3")],
      ),
      1,
    );
    assert.equal(
      await count(
        `SELECT count(*)::int AS total FROM weavejs_task WHERE "userId" = $1`,
        [id("u3")],
      ),
      1,
    );
    assert.equal(
      await count(
        `SELECT count(*)::int AS total FROM weavejs_legal_acceptance WHERE "userId" = $1`,
        [id("u3")],
      ),
      1,
    );
  },
);

test(
  "a locked owned room aborts everything and leaves all rows",
  { skip },
  async () => {
    await insertRoom("lock-a");
    await insertRoom("lock-b");
    await insertMember("lock-a", "u4", "owner");
    await insertMember("lock-b", "u4", "owner");
    await insertRoom("lock-joined");
    await insertMember("lock-joined", "u4", "user");
    await insertEverything("lock-a", "u4");
    await insertEverything("lock-b", "u4");
    const before = await rowsReferencing("lock-a");

    const holder = await pool.connect();
    try {
      await holder.query("BEGIN");
      await holder.query(
        `SELECT "roomId" FROM weavejs_room WHERE "roomId" = $1 FOR UPDATE`,
        [id("lock-b")],
      );

      await assert.rejects(
        deleteUserData(db(), id("u4")),
        OwnedRoomLockedError,
      );
    } finally {
      await holder.query("ROLLBACK");
      holder.release();
    }

    assert.equal(await rowsReferencing("lock-a"), before);
    assert.ok((await rowsReferencing("lock-b")) > 0);
    assert.equal(
      await count(
        `SELECT count(*)::int AS total FROM weavejs_room_user WHERE "userId" = $1`,
        [id("u4")],
      ),
      3,
    );
  },
);

test("a second run succeeds and finds nothing", { skip }, async () => {
  await insertRoom("again");
  await insertMember("again", "u5", "owner");
  await insertEverything("again", "u5");

  await deleteUserData(db(), id("u5"));
  const second = await deleteUserData(db(), id("u5"));

  assert.equal(second.roomsDeleted, 0);
  assert.equal(second.membershipsRemoved, 0);
  assert.deepEqual(second.owners.roomIds, []);
});

test("a failing statement rolls everything back", { skip }, async () => {
  await insertRoom("fail-a");
  await insertMember("fail-a", "u6", "owner");
  await insertEverything("fail-a", "u6");
  const before = await rowsReferencing("fail-a");

  const failing: TransactionalPool = {
    query: pool.query.bind(pool) as TransactionalPool["query"],
    connect: async () => {
      const client = await pool.connect();
      const query = client.query.bind(client) as (
        text: string,
        params?: unknown[],
      ) => Promise<unknown>;
      return {
        release: client.release.bind(client),
        query: (async (text: string, params?: unknown[]) => {
          if (text.startsWith("DELETE FROM weavejs_room_access")) {
            throw new Error("forced failure");
          }
          return query(text, params);
        }) as never,
      };
    },
  };

  await assert.rejects(deleteUserData(failing, id("u6")), /forced failure/);

  assert.equal(await rowsReferencing("fail-a"), before);
});
