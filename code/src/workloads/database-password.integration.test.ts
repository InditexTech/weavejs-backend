// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

// Rotates the password of the database role while pg-boss is running, the way
// an expired cloud token does, and checks that a pg-boss built with a password
// function keeps enqueueing and processing jobs. Needs a PostgreSQL with a
// superuser URL in WORKLOADS_TEST_DATABASE_URL, otherwise it is skipped.

import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import PgBoss from "pg-boss";
import { createDatabasePasswordProvider } from "./database-password.ts";

const url = process.env.WORKLOADS_TEST_DATABASE_URL;
const skip = url ? false : "WORKLOADS_TEST_DATABASE_URL is not set";

const suffix = randomUUID().replaceAll("-", "").slice(0, 8);
const role = `wl_role_${suffix}`;
const schema = `wl_boss_${suffix}`;
const QUEUE = `wl-queue-${suffix}`;

let admin: pg.Client;
let database = "";
let host = "";
let port = 0;
let currentPassword = "first-password";
const bosses: PgBoss[] = [];

const dropConnections = async () => {
  await admin.query(
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename = $1`,
    [role],
  );
  // Lets the pools notice the dropped connections and discard them.
  await new Promise((resolve) => setTimeout(resolve, 300));
};

const rotatePassword = async (next: string) => {
  await admin.query(`ALTER ROLE ${role} PASSWORD '${next}'`);
  await dropConnections();
};

const newBoss = (password: string | (() => Promise<string>)) => {
  const boss = new PgBoss({
    host,
    port,
    database,
    user: role,
    password,
    schema,
    migrate: true,
    max: 2,
  });
  boss.on("error", () => undefined);
  bosses.push(boss);
  return boss;
};

const waitFor = async (check: () => boolean, timeoutMs = 15_000) => {
  const limit = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > limit) {
      throw new Error("timed out waiting for the job to be processed");
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
};

before(async () => {
  if (!url) return;
  const parsed = new URL(url);
  host = parsed.hostname;
  port = Number(parsed.port || 5432);
  database = parsed.pathname.slice(1);

  admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${currentPassword}'`);
  await admin.query(`GRANT CREATE ON DATABASE "${database}" TO ${role}`);
});

after(async () => {
  if (!url) return;
  for (const boss of bosses) {
    await boss.stop({ graceful: false, wait: true }).catch(() => undefined);
  }
  await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await admin.query(`REASSIGN OWNED BY ${role} TO CURRENT_USER`);
  await admin.query(`DROP OWNED BY ${role}`);
  await admin.query(`DROP ROLE ${role}`);
  await admin.end();
});

test(
  "a pg-boss with a password function keeps working after the password changed",
  { skip },
  async () => {
    let requested = 0;
    const getPassword = createDatabasePasswordProvider(
      async () => {
        requested += 1;
        return {
          token: currentPassword,
          expiresOnTimestamp: Date.now() + 1000,
        };
      },
      Date.now,
      0,
    );
    const boss = newBoss(getPassword);
    await boss.start();
    await boss.createQueue(QUEUE);

    const processed: string[] = [];
    await boss.work<{ id: string }>(
      QUEUE,
      { pollingIntervalSeconds: 0.5 },
      async ([job]) => {
        processed.push(job!.data.id);
      },
    );

    await boss.send(QUEUE, { id: "before" });
    await waitFor(() => processed.includes("before"));

    await new Promise((resolve) => setTimeout(resolve, 1100));
    currentPassword = "second-password";
    await rotatePassword(currentPassword);

    const jobId = await boss.send(QUEUE, { id: "after" });
    assert.ok(jobId);
    await waitFor(() => processed.includes("after"));
    assert.ok(requested >= 2, "a new password was requested after rotation");
  },
);

test(
  "a pg-boss with a fixed password cannot reconnect after the password changed",
  { skip },
  async () => {
    const boss = newBoss(currentPassword);
    await boss.start();

    await rotatePassword("third-password");

    let failure = "";
    for (
      let attempt = 0;
      attempt < 10 && !failure.includes("password");
      attempt++
    ) {
      await dropConnections();
      failure = await boss.getQueueSize(QUEUE).then(
        () => "",
        (error: Error) => error.message,
      );
    }

    assert.match(failure, /password authentication failed/);
  },
);
