// SPDX-FileCopyrightText: 2026 2026 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import test from "node:test";
import assert from "node:assert/strict";
import { Readable, Writable } from "node:stream";
import { serveThumbnail } from "./serveThumbnail.ts";
import { thumbnailType } from "./thumbnailType.ts";

const call = async (
  properties: { etag: string; contentType: string } | null,
  headers: Record<string, string> = {},
) => {
  const sent: Record<string, string> = {};
  const chunks: Buffer[] = [];
  let status = 200;
  const res = Object.assign(
    new Writable({
      write(chunk, _encoding, done) {
        chunks.push(chunk);
        done();
      },
    }),
    {
      set: (name: string, value: string) => (sent[name] = value),
      setHeader: (name: string, value: string) => (sent[name] = value),
      status(code: number) {
        status = code;
        return this;
      },
      json() {
        return this;
      },
    },
  );
  const handler = {
    properties: async () => properties,
    fetch: async () => ({
      response: { readableStreamBody: Readable.from([Buffer.from("image")]) },
    }),
  };

  await serveThumbnail(
    handler as never,
    "r1",
    "Room",
    { headers } as never,
    res as never,
  );

  return { status, sent, body: Buffer.concat(chunks).toString() };
};

const STORED = { etag: '"v1"', contentType: "image/webp" };

test("sends a thumbnail that has to be revalidated", async () => {
  const { status, sent, body } = await call(STORED);

  assert.equal(status, 200);
  assert.equal(body, "image");
  assert.equal(sent["Cache-Control"], "private, no-cache");
  assert.equal(sent["ETag"], '"v1"');
  assert.equal(sent["Content-Type"], "image/webp");
});

test("answers 304 when the browser has it already", async () => {
  const { status, body } = await call(STORED, { "if-none-match": '"v1"' });

  assert.equal(status, 304);
  assert.equal(body, "");
});

test("answers 404 without a thumbnail", async () => {
  assert.equal((await call(null)).status, 404);
});

test("reads the type of an upload", () => {
  assert.equal(thumbnailType(Buffer.from([0xff, 0xd8, 0xff, 0])), "image/jpeg");
  assert.equal(thumbnailType(Buffer.from("RIFF0000WEBP")), "image/webp");
  assert.equal(
    thumbnailType(Buffer.from([0x89, 0x50, 0x4e, 0x47])),
    "image/png",
  );
});
