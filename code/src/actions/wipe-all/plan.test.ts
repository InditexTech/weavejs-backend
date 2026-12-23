// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import test from "node:test";
import assert from "node:assert/strict";
import {
  APP_TABLES,
  AUTH_TABLES,
  classifyTables,
  EXPLICIT_WIPE_TABLES,
  KEPT_TABLES,
  QUEUE_TABLES,
  tableKey,
  type TableRef,
} from "./plan.ts";

// Tables named in issue #205.
const ISSUE_APP_TABLES = [
  "weavejs_room",
  "weavejs_page",
  "weavejs_task",
  "weavejs_image",
  "weavejs_video",
  "weavejs_template",
  "weavejs_thread",
  "weavejs_thread_answer",
  "weavejs_connection",
  "weavejs_ai_chat",
  "weavejs_ai_chat_message",
  "weavejs_room_user",
  "weavejs_room_access",
  "weavejs_legal_acceptance",
  "weavejs_notice_acceptance",
];

const all = (): TableRef[] => [
  ...EXPLICIT_WIPE_TABLES,
  ...KEPT_TABLES,
  { schema: "public", name: "mastra_threads" },
  { schema: "public", name: "mastra_messages" },
];

test("every table named in the issue is in scope", () => {
  const scope = new Set(APP_TABLES.map(tableKey));
  for (const name of ISSUE_APP_TABLES) {
    assert.ok(scope.has(`public.${name}`), name);
  }
  assert.deepEqual(
    AUTH_TABLES.map((t) => t.name),
    ["user", "session", "account", "verification"],
  );
});

test("the migration history is never wiped", () => {
  assert.ok(!EXPLICIT_WIPE_TABLES.some((t) => t.name === "SequelizeMeta"));
  assert.ok(KEPT_TABLES.some((t) => t.name === "SequelizeMeta"));
});

test("jobs and schedules are wiped, queue definitions are kept", () => {
  assert.deepEqual(
    QUEUE_TABLES.map((t) => t.name),
    ["job", "archive", "schedule"],
  );
  assert.ok(
    KEPT_TABLES.some((t) => t.schema === "pgboss" && t.name === "queue"),
  );
});

test("a complete database has nothing unlisted", () => {
  const result = classifyTables(all());
  assert.deepEqual(result.unlisted, []);
  assert.equal(result.missing.length, 0);
  assert.ok(result.wipe.some((t) => t.name === "mastra_threads"));
});

test("an unknown table is reported", () => {
  const result = classifyTables([
    ...all(),
    { schema: "public", name: "weavejs_new_feature" },
  ]);
  assert.deepEqual(result.unlisted, [
    { schema: "public", name: "weavejs_new_feature" },
  ]);
});

test("absent tables are reported as missing, not as errors", () => {
  const without = all().filter((t) => t.name !== "weavejs_notice_acceptance");
  const result = classifyTables(without);
  assert.deepEqual(result.missing.map(tableKey), [
    "public.weavejs_notice_acceptance",
  ]);
  assert.deepEqual(result.unlisted, []);
});

test("mastra tables outside public are not trusted", () => {
  const result = classifyTables([{ schema: "auth", name: "mastra_x" }]);
  assert.equal(result.unlisted.length, 1);
});
