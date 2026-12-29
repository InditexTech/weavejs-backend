// SPDX-FileCopyrightText: 2026 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable @typescript-eslint/no-unused-vars */
import test, { mock } from "node:test";
import assert from "node:assert/strict";

type Query = { where: Record<string, unknown>; attributes?: string[] };

const findAll = mock.fn(async (_query: Query) => []);
const findOne = mock.fn(async (_query: Query) => null);
const count = mock.fn(async (_query: Query) => 0);

mock.module("../models/image.js", {
  namedExports: { ImageModel: { findAll, findOne, count } },
});

const { getRoomImages, getTotalRoomImages, getImage } =
  await import("./image.ts");

const lastWhere = (fn: typeof findAll | typeof count) =>
  fn.mock.calls.at(-1)!.arguments[0].where;

test("list hides versions by default", async () => {
  await getRoomImages({ roomId: "r" }, {});
  assert.deepEqual(lastWhere(findAll), { roomId: "r", parentImageId: null });
});

test("list includes versions when asked", async () => {
  await getRoomImages({ roomId: "r", includeVersions: true }, {});
  assert.deepEqual(lastWhere(findAll), { roomId: "r" });
});

test("total uses the same filter as the list", async () => {
  await getTotalRoomImages({ roomId: "r" });
  assert.deepEqual(lastWhere(count), { roomId: "r", parentImageId: null });
  await getTotalRoomImages({ roomId: "r", includeVersions: true });
  assert.deepEqual(lastWhere(count), { roomId: "r" });
});

test("list and single read return parentImageId", async () => {
  await getRoomImages({ roomId: "r" }, {});
  assert.ok(
    findAll.mock.calls
      .at(-1)!
      .arguments[0].attributes!.includes("parentImageId"),
  );
  await getImage({ roomId: "r", imageId: "i" });
  assert.ok(
    findOne.mock.calls
      .at(-1)!
      .arguments[0].attributes!.includes("parentImageId"),
  );
});
