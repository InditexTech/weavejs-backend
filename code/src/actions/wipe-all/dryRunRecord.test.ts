// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createFileRecordStore,
  createRecord,
  isRecordValid,
} from "./dryRunRecord.ts";
import { resolveTarget } from "./targets.ts";

const target = resolveTarget("pro", {
  DATABASE_HOST: "psql-weavejs-pro.postgres.database.azure.com",
  DATABASE_NAME: "weavejs",
  AZURE_STORAGE_ACCOUNT_NAME: "weavejspro",
});
const created = new Date("2026-12-10T12:00:00Z");
const minutesLater = (n: number) => new Date(created.getTime() + n * 60_000);
const record = createRecord(
  target,
  created,
  { "public.weavejs_room": 3 },
  { rooms: 2 },
);

test("a fresh record for the same target is valid", () => {
  assert.equal(isRecordValid(record, target, minutesLater(5)), true);
  assert.equal(isRecordValid(record, target, minutesLater(60)), true);
});

test("a stale record is not valid", () => {
  assert.equal(isRecordValid(record, target, minutesLater(61)), false);
});

test("a record from the future is not valid", () => {
  assert.equal(isRecordValid(record, target, minutesLater(-5)), false);
});

test("a missing record is not valid", () => {
  assert.equal(isRecordValid(undefined, target, created), false);
});

test("a record for another target is not valid", () => {
  for (const tweak of [
    { dbHost: "other" },
    { dbName: "other" },
    { dbPort: "6543" },
    { storageAccount: "weavejsdevelop" },
    { env: "dev" as const },
  ]) {
    assert.equal(
      isRecordValid({ ...record, ...tweak }, target, minutesLater(1)),
      false,
    );
  }
});

test("the file store round-trips and holds no secrets", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wipe-record-"));
  try {
    const store = createFileRecordStore(path.join(dir, "nested"));
    assert.equal(store.read("pro"), undefined);
    store.write(record);
    assert.deepEqual(store.read("pro"), record);
    assert.equal(store.read("dev"), undefined);
    const raw = fs.readFileSync(path.join(dir, "nested", "pro.json"), "utf8");
    assert.doesNotMatch(raw, /AccountKey|password/i);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
