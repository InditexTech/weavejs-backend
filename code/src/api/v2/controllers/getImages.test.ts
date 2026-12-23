// SPDX-FileCopyrightText: 2026 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable @typescript-eslint/no-unused-vars */
import test, { mock } from "node:test";
import assert from "node:assert/strict";

type Filter = { roomId: string; includeVersions?: boolean };

const getRoomImages = mock.fn(async (_filter: Filter, _page: unknown) => [
  { imageId: "a", parentImageId: null },
]);
const getTotalRoomImages = mock.fn(async (_filter: Filter) => 1);

mock.module("../../../database/controllers/image.js", {
  namedExports: { getRoomImages, getTotalRoomImages },
});

const { getImagesController } = await import("./getImages.ts");

const call = async (query: Record<string, string>) => {
  let body: unknown;
  const res = {
    status() {
      return res;
    },
    json(value: unknown) {
      body = value;
      return res;
    },
  };
  await getImagesController()(
    { params: { roomId: "r" }, query } as never,
    res as never,
  );
  return body;
};

test("versions are hidden by default, in items and total", async () => {
  await call({});
  assert.equal(
    getRoomImages.mock.calls.at(-1)!.arguments[0].includeVersions,
    false,
  );
  assert.equal(
    getTotalRoomImages.mock.calls.at(-1)!.arguments[0].includeVersions,
    false,
  );
});

test("includeVersions=true applies to items and total", async () => {
  const body = await call({ includeVersions: "true" });
  assert.equal(
    getRoomImages.mock.calls.at(-1)!.arguments[0].includeVersions,
    true,
  );
  assert.equal(
    getTotalRoomImages.mock.calls.at(-1)!.arguments[0].includeVersions,
    true,
  );
  assert.deepEqual(body, {
    items: [{ imageId: "a", parentImageId: null }],
    total: 1,
  });
});

test("any other includeVersions value hides versions", async () => {
  await call({ includeVersions: "yes" });
  assert.equal(
    getRoomImages.mock.calls.at(-1)!.arguments[0].includeVersions,
    false,
  );
});
