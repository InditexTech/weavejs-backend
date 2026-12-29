// SPDX-FileCopyrightText: 2026 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable @typescript-eslint/no-unused-vars */
import test, { beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import sharp from "sharp";

const png = await sharp({
  create: { width: 2, height: 2, channels: 3, background: "#fff" },
})
  .png()
  .toBuffer();

let record: { status: string; mimeType: string } | null;
let file: Buffer | null;

const getImage = mock.fn(async (..._args: unknown[]) => record);
const start = mock.fn(async (..._args: unknown[]) => "job-1");

mock.module("@/database/controllers/image.js", {
  namedExports: { getImage },
});
mock.module("@/images/persistence.js", {
  namedExports: {
    ImagesPersistenceHandler: class {
      fetch = async () => ({
        response: file && { readableStreamBody: Readable.from([file]) },
      });
    },
  },
});
mock.module("@/workloads/workloads.js", {
  namedExports: {
    getJobHandler: () => ({ startRemoveImageBackgroundJob: start }),
  },
});
mock.module("@/workloads/jobs/remove-image-background/job.js", {
  namedExports: { RemoveImageBackgroundJob: class {} },
});
mock.module("@/config/config.js", {
  namedExports: { getServiceConfig: () => ({}) },
});
mock.module("@/logger/logger.js", {
  namedExports: {
    getLogger: () => ({ child: () => ({ error: () => {} }) }),
  },
});

const { postRemoveBackgroundController } =
  await import("./postRemoveBackground.ts");

const call = async (body: unknown) => {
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
  await postRemoveBackgroundController()(
    {
      params: { roomId: "room-a", imageId: "image-1" },
      session: { user: { id: "u" } },
      headers: { "x-weave-client-id": "c" },
      body,
    } as never,
    res as never,
  );
  return status;
};

beforeEach(() => {
  record = { status: "completed", mimeType: "image/png" };
  file = png;
  getImage.mock.resetCalls();
  start.mock.resetCalls();
});

test("without image the stored file is used", async () => {
  assert.equal(await call({}), 200);
  assert.deepEqual(getImage.mock.calls[0].arguments[0], {
    roomId: "room-a",
    imageId: "image-1",
  });
  assert.deepEqual(start.mock.calls[0].arguments[4], {
    dataBase64: png.toString("base64"),
    contentType: "image/png",
  });
});

test("with image the stored file is not read", async () => {
  const image = {
    dataBase64: png.toString("base64"),
    contentType: "image/png",
  };
  assert.equal(await call({ image }), 200);
  assert.equal(getImage.mock.callCount(), 0);
});

for (const [name, setup, expected] of [
  ["unknown image", () => (record = null), 404],
  [
    "image not completed",
    () => (record = { status: "pending", mimeType: "image/png" }),
    404,
  ],
  ["missing file", () => (file = null), 404],
  ["undecodable file", () => (file = Buffer.from("nope")), 400],
] as const) {
  test(`${name} returns ${expected} and starts no job`, async () => {
    setup();
    assert.equal(await call({}), expected);
    assert.equal(start.mock.callCount(), 0);
  });
}

test("a null image is rejected", async () => {
  assert.equal(await call({ image: null }), 400);
  assert.equal(start.mock.callCount(), 0);
});
