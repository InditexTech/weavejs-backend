// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

// Runs .github/scripts/room-retention-run.sh against a fake backend and checks
// what it prints when the backend answers with a status it does not handle.

import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";

const SCRIPT = path.resolve(
  import.meta.dirname,
  "../../../../.github/scripts/room-retention-run.sh",
);
const TOKEN = "super-secret-retention-token";

const hasTool = (tool: string) =>
  spawnSync(tool, ["--version"], { stdio: "ignore" }).status === 0;
const skip =
  hasTool("curl") && hasTool("jq") ? false : "curl and jq are required";

type Reply = { status: number; body: string };
let start: Reply = { status: 202, body: '{"runId":"run-1"}' };
let read: Reply = { status: 200, body: "{}" };
let server: Server;
let host = "";

before(async () => {
  server = createServer((req, res) => {
    const reply = req.method === "POST" ? start : read;
    res.writeHead(reply.status, { "content-type": "application/json" });
    res.end(reply.body);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => {
  server.close();
});

const runScript = () =>
  new Promise<{ code: number | null; output: string }>((resolve) => {
    const child = spawn("bash", [SCRIPT], {
      env: {
        PATH: process.env.PATH,
        APP_HOST: host,
        HUB_NAME: "weavejs",
        RETENTION_BASE_PATH: "/api",
        RETENTION_TRIGGER_TOKEN: TOKEN,
        RETENTION_POLL_INTERVAL_SECONDS: "0",
        RETENTION_POLL_TIMEOUT_MINUTES: "1",
      },
    });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("close", (code) => resolve({ code, output }));
  });

test("a 500 with a message is explained", { skip }, async () => {
  start = {
    status: 500,
    body: '{"status":"KO","message":"Error starting the retention run"}',
  };

  const { code, output } = await runScript();

  assert.equal(code, 1);
  assert.match(
    output,
    /unexpected answer starting the run \(HTTP 500\): Error starting the retention run/,
  );
});

test(
  "a 500 with an empty body says there is no message",
  { skip },
  async () => {
    start = { status: 500, body: "" };

    const { code, output } = await runScript();

    assert.equal(code, 1);
    assert.match(output, /\(HTTP 500\): no message in the response/);
  },
);

test(
  "a 500 with a body that is not JSON says there is no message",
  { skip },
  async () => {
    start = { status: 500, body: "<html>Bad gateway</html>" };

    const { code, output } = await runScript();

    assert.equal(code, 1);
    assert.match(output, /\(HTTP 500\): no message in the response/);
  },
);

test("the token is never printed", { skip }, async () => {
  start = {
    status: 500,
    body: JSON.stringify({ message: `rejected ${TOKEN} by mistake` }),
  };

  const { code, output } = await runScript();

  assert.equal(code, 1);
  assert.ok(!output.includes(TOKEN));
  assert.match(output, /rejected \*\*\* by mistake/);
});

test(
  "an unexpected status while reading the run is explained",
  { skip },
  async () => {
    start = { status: 202, body: '{"runId":"run-1"}' };
    read = { status: 418, body: '{"message":"teapot"}' };

    const { code, output } = await runScript();

    assert.equal(code, 1);
    assert.match(
      output,
      /unexpected answer reading the run \(HTTP 418\): teapot/,
    );
  },
);
