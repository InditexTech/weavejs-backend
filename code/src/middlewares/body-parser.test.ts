// SPDX-FileCopyrightText: 2026 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import test, { after, before, mock } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import express, { Router, json, raw } from "express";

mock.module("../logger/logger.js", {
  namedExports: {
    getLogger: () => ({ child: () => ({ info: () => {} }) }),
  },
});

const { setupBodyParserMiddleware } = await import("./body-parser.ts");

const MB = 1024 * 1024;

const payload = (bytes: number) => JSON.stringify({ data: "x".repeat(bytes) });

let server: Server;
let base = "";

before(async () => {
  const router = Router();
  setupBodyParserMiddleware(router, "/api");

  router.post("/default", (req, res) => {
    res.json({ size: JSON.stringify(req.body).length });
  });
  router.post("/own-json", json({ limit: "15mb" }), (req, res) => {
    res.json({ size: JSON.stringify(req.body).length });
  });
  router.post("/own-raw", raw({ type: "*/*", limit: "5mb" }), (req, res) => {
    res.json({ size: Buffer.isBuffer(req.body) ? req.body.length : 0 });
  });
  router.post("/own-small", json({ limit: "2kb" }), (req, res) => {
    res.json({ size: JSON.stringify(req.body).length });
  });
  router.get("/default", (_req, res) => {
    res.json({ ok: true });
  });

  const app = express();
  app.use("/api", router);

  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

after(() => {
  server.close();
});

const post = (path: string, body: string) =>
  fetch(`${base}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });

test("a route without its own parser keeps the 1 MB limit", async () => {
  assert.equal((await post("/default", payload(0.9 * MB))).status, 200);
  assert.equal((await post("/default", payload(1.2 * MB))).status, 413);
});

test("a route with its own json limit is not cut at 1 MB", async () => {
  assert.equal((await post("/own-json", payload(1.2 * MB))).status, 200);
  assert.equal((await post("/own-json", payload(5 * MB))).status, 200);
});

test("a route with its own json limit still enforces that limit", async () => {
  assert.equal((await post("/own-json", payload(16 * MB))).status, 413);
});

test("a route with a lower own limit enforces the lower limit", async () => {
  assert.equal((await post("/own-small", payload(1024))).status, 200);
  assert.equal((await post("/own-small", payload(4096))).status, 413);
});

test("a route with its own raw parser is not cut at 1 MB", async () => {
  assert.equal((await post("/own-raw", "x".repeat(2 * MB))).status, 200);
});

test("requests without a body are unaffected", async () => {
  assert.equal((await fetch(`${base}/default`)).status, 200);
});
