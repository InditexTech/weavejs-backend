// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

// Runs against a real PostgreSQL where all migrations were applied. Skipped
// unless NOTICE_TEST_DATABASE_URL is set.

import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Sequelize } from "sequelize";
import { defineNoticeAcceptanceModel } from "../models/notice-acceptance.ts";
import { NoticeAcceptanceModel } from "../models/notice-acceptance.ts";
import { createNoticeAcceptance } from "./notice-acceptance.ts";

const url = process.env.NOTICE_TEST_DATABASE_URL;
const skip = url ? false : "NOTICE_TEST_DATABASE_URL is not set";

const userId = `u-${randomUUID()}`;
let sequelize: Sequelize;

before(async () => {
  if (!url) return;
  sequelize = new Sequelize(url, { logging: false });
  await defineNoticeAcceptanceModel(sequelize);
});

after(async () => {
  if (!url) return;
  await NoticeAcceptanceModel.destroy({ where: { userId } });
  await sequelize.close();
});

test("a record round-trips with a timestamp", { skip }, async () => {
  const id = randomUUID();
  await createNoticeAcceptance({
    id,
    userId,
    roomId: "room-not-in-db",
    action: "join",
    noticeVersion: "v1",
  });

  const found = await NoticeAcceptanceModel.findAll({ where: { userId } });
  assert.equal(found.length, 1);
  assert.equal(found[0]!.id, id);
  assert.equal(found[0]!.roomId, "room-not-in-db");
  assert.equal(found[0]!.action, "join");
  assert.equal(found[0]!.noticeVersion, "v1");
  assert.ok(found[0]!.acceptedAt instanceof Date);
});

test("the same user can have several records", { skip }, async () => {
  for (const roomId of ["a", "b"]) {
    await createNoticeAcceptance({
      id: randomUUID(),
      userId,
      roomId,
      action: "create",
      noticeVersion: "v1",
    });
  }
  const count = await NoticeAcceptanceModel.count({ where: { userId } });
  assert.equal(count, 3);
});

test(
  "a record written in a rolled back transaction is not stored",
  { skip },
  async () => {
    const before = await NoticeAcceptanceModel.count({ where: { userId } });
    await assert.rejects(
      sequelize.transaction(async (transaction) => {
        await createNoticeAcceptance(
          {
            id: randomUUID(),
            userId,
            roomId: "rolled-back",
            action: "create",
            noticeVersion: "v1",
          },
          { transaction },
        );
        throw new Error("rollback");
      }),
      /rollback/,
    );
    const after = await NoticeAcceptanceModel.count({ where: { userId } });
    assert.equal(after, before);
  },
);
