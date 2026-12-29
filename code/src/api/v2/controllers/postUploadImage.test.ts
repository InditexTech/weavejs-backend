// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable @typescript-eslint/no-unused-vars */
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";

const persist = mock.fn(async (..._args: unknown[]) => {});
const createImage = mock.fn(async (..._args: unknown[]) => ({
  toJSON: () => ({}),
}));

mock.module("@/images/persistence.js", {
  namedExports: {
    ImagesPersistenceHandler: class {
      exists = async () => false;
      persist = persist;
    },
  },
});
const images = new Map<
  string,
  { imageId: string; parentImageId: string | null }
>();
const getImage = mock.fn(
  async ({ roomId, imageId }: { roomId: string; imageId: string }) =>
    images.get(`${roomId}/${imageId}`) ?? null,
);

mock.module("@/database/controllers/image.js", {
  namedExports: { createImage, getImage },
});
mock.module("@/comm-bus/comm-bus.js", {
  namedExports: { broadcastToRoom: () => {} },
});
mock.module("@/config/config.js", {
  namedExports: { getServiceConfig: () => ({}) },
});

const { postUploadImageController } = await import("./postUploadImage.ts");

const ORIGINAL = "223e4567-e89b-12d3-a456-426614174001";
const VERSION = "323e4567-e89b-12d3-a456-426614174002";
const FOREIGN = "423e4567-e89b-12d3-a456-426614174003";
images.set(`room-a/${ORIGINAL}`, { imageId: ORIGINAL, parentImageId: null });
images.set(`room-a/${VERSION}`, { imageId: VERSION, parentImageId: ORIGINAL });
images.set(`room-b/${FOREIGN}`, { imageId: FOREIGN, parentImageId: null });

const call = async (buffer: Buffer, extra: Record<string, unknown> = {}) => {
  let status = 0;
  const res = {
    status(code: number) {
      status = code;
      return res;
    },
    json() {
      return res;
    },
  };
  await postUploadImageController()(
    {
      params: { roomId: "room-a" },
      body: { imageId: "123e4567-e89b-12d3-a456-426614174000", ...extra },
      file: {
        buffer,
        size: buffer.length,
        mimetype: "image/png",
      },
    } as never,
    res as never,
  );
  return status;
};

const png = () =>
  sharp({
    create: { width: 2, height: 2, channels: 3, background: "#fff" },
  })
    .png()
    .toBuffer();

const lastCreated = () =>
  createImage.mock.calls.at(-1)!.arguments[0] as Record<string, unknown>;

const reset = () => {
  persist.mock.resetCalls();
  createImage.mock.resetCalls();
};

test("undecodable upload returns 400 and persists nothing", async () => {
  persist.mock.resetCalls();
  createImage.mock.resetCalls();
  assert.equal(await call(Buffer.from("not an image")), 400);
  assert.equal(persist.mock.callCount(), 0);
  assert.equal(createImage.mock.callCount(), 0);
});

test("valid upload is persisted", async () => {
  persist.mock.resetCalls();
  assert.equal(await call(await png()), 201);
  assert.equal(persist.mock.callCount(), 1);
});

test("upload without a parent is stored as uploaded", async () => {
  reset();
  assert.equal(await call(await png()), 201);
  assert.equal(lastCreated().operation, "uploaded");
  assert.equal(lastCreated().parentImageId, null);
});

test("valid parent is stored with the adjustment operation", async () => {
  reset();
  assert.equal(await call(await png(), { parentImageId: ORIGINAL }), 201);
  assert.equal(lastCreated().operation, "image-adjustment");
  assert.equal(lastCreated().parentImageId, ORIGINAL);
});

test("a parent that is a version links to its original", async () => {
  reset();
  assert.equal(await call(await png(), { parentImageId: VERSION }), 201);
  assert.equal(lastCreated().parentImageId, ORIGINAL);
});

for (const [name, parentImageId] of [
  ["unknown parent", "523e4567-e89b-12d3-a456-426614174004"],
  ["parent of another room", FOREIGN],
  ["empty parent", ""],
  ["malformed parent", "not-a-uuid"],
] as const) {
  test(`${name} returns 400 and persists nothing`, async () => {
    reset();
    assert.equal(await call(await png(), { parentImageId }), 400);
    assert.equal(persist.mock.callCount(), 0);
    assert.equal(createImage.mock.callCount(), 0);
  });
}
