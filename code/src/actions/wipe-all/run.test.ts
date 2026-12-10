// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import test from "node:test";
import assert from "node:assert/strict";
import { AbortRun } from "../room-retention/errors.ts";
import { createLogger } from "../room-retention/logger.ts";
import type { BlobInfo, BlobStore } from "../room-retention/sweep.ts";
import type { WipeDb } from "./database.ts";
import {
  createRecord,
  type DryRunRecord,
  type RecordStore,
} from "./dryRunRecord.ts";
import type { Options } from "./environment.ts";
import {
  classifyTables,
  EXPLICIT_WIPE_TABLES,
  KEPT_TABLES,
  tableKey,
  type TableRef,
} from "./plan.ts";
import { runWipe, type RunDeps } from "./run.ts";
import { resolveTarget, type EnvName } from "./targets.ts";
import { findLeftovers } from "./verify.ts";

const HOSTS: Record<EnvName, [string, string]> = {
  local: ["localhost", "weavejsdevelop"],
  dev: ["psql-weavejs-develop.postgres.database.azure.com", "weavejsdevelop"],
  pro: ["psql-weavejs-pro.postgres.database.azure.com", "weavejspro"],
};

const target = (env: EnvName) =>
  resolveTarget(env, {
    DATABASE_HOST: HOSTS[env][0],
    DATABASE_NAME: "weavejs",
    AZURE_STORAGE_ACCOUNT_NAME: HOSTS[env][1],
  });

const CONTAINERS = ["rooms", "images"];

const fakeDb = (
  opts: {
    extra?: TableRef[];
    jobs?: Record<string, number>;
    sessions?: number;
    leaveBehind?: boolean;
  } = {},
) => {
  const rows: Record<string, number> = {};
  for (const t of EXPLICIT_WIPE_TABLES) rows[tableKey(t)] = 3;
  const calls = { wipe: 0 };
  const db: WipeDb = {
    classify: async () =>
      classifyTables([
        ...EXPLICIT_WIPE_TABLES.filter(
          (t) => t.name !== "weavejs_notice_acceptance",
        ),
        ...KEPT_TABLES,
        ...(opts.extra ?? []),
      ]),
    count: async (tables) =>
      Object.fromEntries(
        tables.map((t) => [tableKey(t), rows[tableKey(t)] ?? 0]),
      ),
    jobsByState: async () => opts.jobs ?? {},
    activity: async () => ({
      activeJobs: opts.jobs?.active ?? 0,
      recentSessions: opts.sessions ?? 0,
    }),
    wipe: async (tables) => {
      calls.wipe++;
      if (opts.leaveBehind) return;
      for (const t of tables) rows[tableKey(t)] = 0;
    },
  };
  return { db, rows, calls };
};

const memoryStore = () => {
  const containers: Record<string, string[]> = {
    rooms: ["a", "b"],
    images: ["c"],
  };
  const store: BlobStore = {
    containerExists: async (n) => n in containers,
    async *list(n): AsyncIterable<BlobInfo> {
      for (const b of [...containers[n]]) yield { name: b };
    },
    delete: async (n, b) => {
      containers[n] = containers[n].filter((x) => x !== b);
    },
  };
  return { store, containers };
};

const memoryRecords = (initial?: DryRunRecord) => {
  let record = initial;
  const writes: DryRunRecord[] = [];
  const records: RecordStore = {
    write: (r) => {
      record = r;
      writes.push(r);
    },
    read: () => record,
  };
  return { records, writes };
};

const setup = (
  env: EnvName,
  overrides: Partial<Options> = {},
  extra: Partial<RunDeps> & {
    dbOpts?: Parameters<typeof fakeDb>[0];
    record?: DryRunRecord;
  } = {},
) => {
  const fake = fakeDb(extra.dbOpts);
  const blobs = memoryStore();
  const rec = memoryRecords(extra.record);
  const lines: string[] = [];
  const deps: RunDeps = {
    options: {
      env,
      execute: false,
      blobs: false,
      force: false,
      allowUnlisted: false,
      ...overrides,
    },
    target: target(env),
    containers: CONTAINERS,
    db: fake.db,
    store: blobs.store,
    records: rec.records,
    confirm: async () => env,
    interactive: true,
    now: new Date("2026-12-10T12:00:00Z"),
    log: (l) => lines.push(l),
    warn: (l) => lines.push(`WARN ${l}`),
    ...extra,
  };
  return { deps, fake, blobs, rec, lines };
};

const nowIso = "2026-12-10T11:30:00Z";
const freshRecord = (
  env: EnvName,
  tweak: Partial<DryRunRecord> = {},
): DryRunRecord => ({
  ...createRecord(target(env), new Date(nowIso), {}, {}),
  ...tweak,
});

test("dry run deletes nothing, reports counts and writes a record", async () => {
  const { deps, fake, blobs, rec, lines } = setup("dev");
  const summary = await runWipe(deps);

  assert.deepEqual(summary, { executed: false, ok: true, leftovers: [] });
  assert.equal(fake.calls.wipe, 0);
  assert.deepEqual(blobs.containers, { rooms: ["a", "b"], images: ["c"] });
  assert.equal(rec.writes.length, 1);
  assert.ok(lines.some((l) => l.startsWith("environment: dev")));
  assert.ok(lines.includes("  rooms: 2"));
  assert.ok(lines.some((l) => l.includes("public.weavejs_room: 3")));
  assert.ok(
    lines.some((l) =>
      l.includes("not present, skipped: public.weavejs_notice_acceptance"),
    ),
  );
});

test("dry run is repeatable", async () => {
  const a = await runWipe(setup("dev").deps);
  const first = setup("dev");
  await runWipe(first.deps);
  await runWipe(first.deps);
  assert.deepEqual(first.rec.writes[0].tables, first.rec.writes[1].tables);
  assert.equal(a.ok, true);
});

test("execute wipes database and blobs and verifies", async () => {
  const { deps, fake, blobs, lines } = setup("dev", { execute: true });
  const summary = await runWipe(deps);

  assert.deepEqual(summary, { executed: true, ok: true, leftovers: [] });
  assert.equal(fake.calls.wipe, 1);
  assert.deepEqual(blobs.containers, { rooms: [], images: [] });
  assert.ok(
    lines.some(
      (l) => l.includes("before: ") && l.includes("after: 0 rows, 0 blobs"),
    ),
  );
});

test("local skips blobs by default", async () => {
  const { deps, blobs, lines } = setup("local", { execute: true });
  const summary = await runWipe(deps);

  assert.equal(summary.ok, true);
  assert.deepEqual(blobs.containers, { rooms: ["a", "b"], images: ["c"] });
  assert.ok(lines.some((l) => l.startsWith("WARN blobs skipped")));
  assert.ok(!lines.includes("blobs:"));
});

test("local wipes blobs with --blobs", async () => {
  const { deps, blobs } = setup("local", { execute: true, blobs: true });
  await runWipe(deps);
  assert.deepEqual(blobs.containers, { rooms: [], images: [] });
});

test("an unlisted table is reported in a dry run and blocks a real run", async () => {
  const extra = [{ schema: "public", name: "weavejs_new" }];
  const dry = setup("dev", {}, { dbOpts: { extra } });
  await runWipe(dry.deps);
  assert.ok(
    dry.lines.some(
      (l) => l.includes("unlisted table") && l.includes("weavejs_new"),
    ),
  );

  const real = setup("dev", { execute: true }, { dbOpts: { extra } });
  await assert.rejects(() => runWipe(real.deps), AbortRun);
  assert.equal(real.fake.calls.wipe, 0);
  assert.deepEqual(real.blobs.containers, { rooms: ["a", "b"], images: ["c"] });
});

test("--allow-unlisted lets a real run continue", async () => {
  const extra = [{ schema: "public", name: "weavejs_new" }];
  const { deps, fake } = setup(
    "dev",
    { execute: true, allowUnlisted: true },
    { dbOpts: { extra } },
  );
  await runWipe(deps);
  assert.equal(fake.calls.wipe, 1);
});

test("active jobs stop dev and pro, warn on local", async () => {
  const dbOpts = { jobs: { active: 2 } };

  const dev = setup("dev", { execute: true }, { dbOpts });
  await assert.rejects(() => runWipe(dev.deps), /seems to be running/);
  assert.equal(dev.fake.calls.wipe, 0);

  const pro = setup(
    "pro",
    { execute: true },
    { dbOpts, record: freshRecord("pro") },
  );
  await assert.rejects(() => runWipe(pro.deps), /seems to be running/);

  const local = setup("local", { execute: true }, { dbOpts });
  await runWipe(local.deps);
  assert.equal(local.fake.calls.wipe, 1);
  assert.ok(
    local.lines.some((l) => l.startsWith("WARN the application seems")),
  );
});

test("recent sessions count as activity and --force continues", async () => {
  const dbOpts = { sessions: 4 };
  await assert.rejects(
    () => runWipe(setup("dev", { execute: true }, { dbOpts }).deps),
    AbortRun,
  );
  const forced = setup("dev", { execute: true, force: true }, { dbOpts });
  await runWipe(forced.deps);
  assert.equal(forced.fake.calls.wipe, 1);
});

test("pro needs a recent dry run for the same target", async () => {
  const none = setup("pro", { execute: true });
  await assert.rejects(() => runWipe(none.deps), /no recent dry run/);
  assert.equal(none.fake.calls.wipe, 0);

  const stale = setup(
    "pro",
    { execute: true },
    { record: freshRecord("pro", { createdAt: "2026-12-10T09:00:00Z" }) },
  );
  await assert.rejects(() => runWipe(stale.deps), /no recent dry run/);

  const other = setup(
    "pro",
    { execute: true },
    { record: freshRecord("pro", { dbHost: "other-host" }) },
  );
  await assert.rejects(() => runWipe(other.deps), /no recent dry run/);

  const account = setup(
    "pro",
    { execute: true },
    { record: freshRecord("pro", { storageAccount: "weavejsdevelop" }) },
  );
  await assert.rejects(() => runWipe(account.deps), /no recent dry run/);
});

test("pro needs an interactive terminal", async () => {
  const { deps, fake } = setup(
    "pro",
    { execute: true },
    { record: freshRecord("pro"), interactive: false },
  );
  await assert.rejects(() => runWipe(deps), /interactive terminal/);
  assert.equal(fake.calls.wipe, 0);
});

test("pro needs the typed confirmation", async () => {
  const wrong = setup(
    "pro",
    { execute: true },
    { record: freshRecord("pro"), confirm: async () => "yes" },
  );
  await assert.rejects(() => runWipe(wrong.deps), /confirmation did not match/);
  assert.equal(wrong.fake.calls.wipe, 0);
  assert.deepEqual(wrong.blobs.containers, {
    rooms: ["a", "b"],
    images: ["c"],
  });

  const right = setup(
    "pro",
    { execute: true },
    { record: freshRecord("pro"), confirm: async () => "pro" },
  );
  assert.equal((await runWipe(right.deps)).ok, true);
  assert.equal(right.fake.calls.wipe, 1);
});

test("a dry run followed by a real run works for pro", async () => {
  const dry = setup("pro");
  await runWipe(dry.deps);
  const real = setup(
    "pro",
    { execute: true },
    {
      record: dry.rec.writes[0],
      confirm: async () => "pro",
      now: new Date(
        new Date(dry.rec.writes[0].createdAt).getTime() + 5 * 60_000,
      ),
    },
  );
  assert.equal((await runWipe(real.deps)).ok, true);
});

test("leftovers fail the verification and are named", async () => {
  const { deps } = setup(
    "dev",
    { execute: true },
    { dbOpts: { leaveBehind: true } },
  );
  const summary = await runWipe(deps);
  assert.equal(summary.executed, true);
  assert.equal(summary.ok, false);
  assert.ok(summary.leftovers.includes("public.weavejs_room: 3 rows"));
});

test("findLeftovers lists tables and blobs", () => {
  assert.deepEqual(findLeftovers({ a: 0, b: 2 }, { c: 0, d: 1, e: null }), [
    "b: 2 rows",
    "d: 1 blobs",
  ]);
  assert.deepEqual(findLeftovers({ a: 0 }, { c: null }), []);
});

test("output goes through the redacting logger", async () => {
  const out: string[] = [];
  const logger = createLogger((line) => out.push(line));
  const extra = [{ schema: "public", name: "jane@example.com" }];
  const { deps } = setup(
    "dev",
    {},
    { dbOpts: { extra }, log: logger.info, warn: logger.warn },
  );
  await runWipe(deps);
  assert.ok(out.some((l) => l.includes("[redacted-email]")));
  assert.ok(!out.some((l) => l.includes("jane@example.com")));
});
