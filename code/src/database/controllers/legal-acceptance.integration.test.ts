// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

// Runs against a real PostgreSQL where all migrations were applied. Skipped
// unless LEGAL_TEST_DATABASE_URL is set.

import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Sequelize } from "sequelize";
import {
  LegalAcceptanceModel,
  defineLegalAcceptanceModel,
} from "../models/legal-acceptance.ts";
import {
  createLegalAcceptances,
  listLegalAcceptancesByUser,
} from "./legal-acceptance.ts";

const url = process.env.LEGAL_TEST_DATABASE_URL;
const skip = url ? false : "LEGAL_TEST_DATABASE_URL is not set";

const userId = `u-${randomUUID()}`;
const docs = [
  { documentSlug: "legal-notice", documentVersion: "1" },
  { documentSlug: "privacy-policy", documentVersion: "1" },
];
let sequelize: Sequelize;

before(async () => {
  if (!url) return;
  sequelize = new Sequelize(url, { logging: false });
  defineLegalAcceptanceModel(sequelize);
});

after(async () => {
  if (!url) return;
  await LegalAcceptanceModel.destroy({ where: { userId } });
  await sequelize.close();
});

test("records round-trip with action and timestamp", { skip }, async () => {
  await createLegalAcceptances(userId, "accept", docs);

  const found = await listLegalAcceptancesByUser(userId);
  assert.equal(found.length, 2);
  assert.deepEqual(found.map((r) => r.documentSlug).sort(), [
    "legal-notice",
    "privacy-policy",
  ]);
  assert.ok(found.every((r) => r.action === "accept"));
  assert.ok(found.every((r) => r.acceptedAt instanceof Date));
});

test("repeating the same versions is a no-op", { skip }, async () => {
  await createLegalAcceptances(userId, "accept", docs);
  await createLegalAcceptances(userId, "reaccept", docs);

  const found = await listLegalAcceptancesByUser(userId);
  assert.equal(found.length, 2);
  assert.ok(found.every((r) => r.action === "accept"));
});

test("newer versions are added and older ones remain", { skip }, async () => {
  await createLegalAcceptances(userId, "reaccept", [
    { documentSlug: "legal-notice", documentVersion: "2" },
  ]);

  const found = await listLegalAcceptancesByUser(userId);
  assert.equal(found.length, 3);
  const newer = found.find((r) => r.documentVersion === "2");
  assert.equal(newer?.action, "reaccept");
});

test("a rolled back transaction leaves no rows", { skip }, async () => {
  const other = `u-${randomUUID()}`;
  const transaction = await sequelize.transaction();
  await createLegalAcceptances(other, "accept", docs, { transaction });
  await transaction.rollback();

  assert.equal((await listLegalAcceptancesByUser(other)).length, 0);
});

test(
  "without a caller transaction the insert runs in its own",
  { skip },
  async () => {
    const other = `u-${randomUUID()}`;
    const original = sequelize.transaction.bind(sequelize);
    let opened = 0;
    (sequelize as { transaction: unknown }).transaction = (
      ...args: unknown[]
    ) => {
      opened++;
      return (original as (...a: unknown[]) => unknown)(...args);
    };
    try {
      await createLegalAcceptances(other, "accept", docs);
      assert.equal(opened, 1);
      assert.equal((await listLegalAcceptancesByUser(other)).length, 2);
    } finally {
      (sequelize as { transaction: unknown }).transaction = original;
      await LegalAcceptanceModel.destroy({ where: { userId: other } });
    }
  },
);

test("records of other users are not returned", { skip }, async () => {
  const other = `u-${randomUUID()}`;
  try {
    await createLegalAcceptances(other, "accept", docs);
    const mine = await listLegalAcceptancesByUser(userId);
    assert.ok(mine.every((r) => r.userId === userId));
  } finally {
    await LegalAcceptanceModel.destroy({ where: { userId: other } });
  }
});

test("an empty list writes nothing", { skip }, async () => {
  const other = `u-${randomUUID()}`;
  await createLegalAcceptances(other, "accept", []);
  assert.equal((await listLegalAcceptancesByUser(other)).length, 0);
});
