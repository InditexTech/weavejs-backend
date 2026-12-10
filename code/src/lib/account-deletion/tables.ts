// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

// How account deletion treats every table that has a userId column. A test
// fails when a table with that column is not listed here, so new personal data
// is never left behind without a decision.

// Rows of the user are deleted.
export const USER_TABLES_DELETED: ReadonlySet<string> = new Set([
  "weavejs_room_user",
  "weavejs_room_access",
]);

// Authored content: deleted only together with the rooms the user owns, and
// otherwise left untouched, keeping a userId that no longer resolves.
export const USER_TABLES_LEFT: ReadonlySet<string> = new Set([
  "weavejs_task",
  "weavejs_thread",
  "weavejs_thread_answer",
]);

// Kept on purpose, as a trace.
export const USER_TABLES_RETAINED: ReadonlySet<string> = new Set([
  "weavejs_legal_acceptance",
]);
