// SPDX-FileCopyrightText: 2026 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";

const { uploadSingleFile, UPLOAD_LIMITS } = await import("./upload.ts");

let server: Server;
let url = "";

before(async () => {
  const app = express();
  app.post("/upload", uploadSingleFile("file"), (req, res) => {
    res.json({ size: req.file?.size, fields: Object.keys(req.body) });
  });

  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/upload`;
});

after(() => {
  server.close();
});

const form = (fields: Record<string, string> = {}, fileField = "file") => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    data.append(name, value);
  }
  data.append(fileField, new Blob(["content"]), "file.bin");
  return data;
};

const post = (body: FormData) => fetch(url, { method: "POST", body });

const manyFields = (count: number) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, i) => [`field${i}`, "value"]),
  );

test("accepts a file with fields within the limits", async () => {
  const response = await post(form({ imageId: "a", parentImageId: "b" }));

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    size: 7,
    fields: ["imageId", "parentImageId"],
  });
});

test("rejects too many text fields", async () => {
  const response = await post(form(manyFields(UPLOAD_LIMITS.fields + 1)));

  assert.equal(response.status, 413);
});

test("rejects a text field that is too large", async () => {
  const value = "x".repeat(UPLOAD_LIMITS.fieldSize + 1);

  assert.equal((await post(form({ type: value }))).status, 413);
});

test("rejects a second file", async () => {
  const data = form();
  data.append("file", new Blob(["content"]), "other.bin");

  assert.equal((await post(data)).status, 413);
});

test("rejects a file in an unexpected field", async () => {
  assert.equal((await post(form({}, "other"))).status, 400);
});
