// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import {
  CASCADED_ROOM_TABLES,
  ROOM_TABLE,
  ROOM_TABLES_DELETE_ORDER,
} from "../room-retention/tables.js";

export type TableRef = { schema: string; name: string };

export const tableKey = (table: TableRef): string =>
  `${table.schema}.${table.name}`;

const inSchema = (schema: string, names: readonly string[]): TableRef[] =>
  names.map((name) => ({ schema, name }));

// Tables with no entry in the room delete order because they cascade from a
// parent or are not tied to a room.
const OTHER_APP_TABLES = [
  "weavejs_thread_answer",
  "weavejs_ai_chat_message",
  "weavejs_legal_acceptance",
  // Its migration was superseded, so it only exists in some environments.
  "weavejs_notice_acceptance",
] as const;

export const APP_TABLES: readonly TableRef[] = inSchema("public", [
  ROOM_TABLE,
  ...ROOM_TABLES_DELETE_ORDER,
  ...CASCADED_ROOM_TABLES,
  ...OTHER_APP_TABLES,
]);

export const AUTH_TABLES: readonly TableRef[] = inSchema("auth", [
  "user",
  "session",
  "account",
  "verification",
]);

// pg-boss keeps each queue in a partition of pgboss.job. The queue
// definitions, the subscriptions and the schema version are kept.
export const QUEUE_TABLES: readonly TableRef[] = inSchema("pgboss", [
  "job",
  "archive",
  "schedule",
]);

// The set of Mastra tables depends on the Mastra version, so they are found
// by prefix.
export const MASTRA_SCHEMA = "public";
export const MASTRA_PREFIX = "mastra_";

export const isMastraTable = (table: TableRef): boolean =>
  table.schema === MASTRA_SCHEMA && table.name.startsWith(MASTRA_PREFIX);

export const KEPT_TABLES: readonly TableRef[] = [
  { schema: "public", name: "SequelizeMeta" },
  ...inSchema("pgboss", ["queue", "subscription", "version"]),
];

// Schemas that are checked for tables the tool does not know.
export const WATCHED_SCHEMAS = ["public", "auth", "pgboss"] as const;

export const EXPLICIT_WIPE_TABLES: readonly TableRef[] = [
  ...APP_TABLES,
  ...AUTH_TABLES,
  ...QUEUE_TABLES,
];

export type Classification = {
  wipe: TableRef[];
  missing: TableRef[];
  kept: TableRef[];
  unlisted: TableRef[];
};

// existing: every ordinary table found in the watched schemas.
export const classifyTables = (
  existing: readonly TableRef[],
): Classification => {
  const present = new Set(existing.map(tableKey));
  const explicit = new Set(EXPLICIT_WIPE_TABLES.map(tableKey));
  const kept = new Set(KEPT_TABLES.map(tableKey));

  const wipe: TableRef[] = [];
  const keptFound: TableRef[] = [];
  const unlisted: TableRef[] = [];

  for (const table of existing) {
    const key = tableKey(table);
    if (explicit.has(key) || isMastraTable(table)) {
      wipe.push(table);
    } else if (kept.has(key)) {
      keptFound.push(table);
    } else {
      unlisted.push(table);
    }
  }

  return {
    wipe,
    missing: EXPLICIT_WIPE_TABLES.filter((t) => !present.has(tableKey(t))),
    kept: keptFound,
    unlisted,
  };
};
