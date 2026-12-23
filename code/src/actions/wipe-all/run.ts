// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { AbortRun } from "../room-retention/errors.js";
import type { BlobStore } from "../room-retention/sweep.js";
import { type BlobCounts, countBlobs, deleteBlobs } from "./blobs.js";
import type { WipeDb } from "./database.js";
import {
  createRecord,
  isRecordValid,
  type RecordStore,
} from "./dryRunRecord.js";
import type { Options } from "./environment.js";
import { tableKey } from "./plan.js";
import { findLeftovers } from "./verify.js";
import {
  describeTarget,
  type ResolvedTarget,
  SHARED_STORAGE_WITH_DEV,
} from "./targets.js";

export type RunDeps = {
  options: Options;
  target: ResolvedTarget;
  containers: readonly string[];
  db: WipeDb;
  store: BlobStore;
  records: RecordStore;
  confirm: (question: string) => Promise<string>;
  interactive: boolean;
  now: Date;
  log: (line: string) => void;
  warn: (line: string) => void;
};

export type Summary = {
  executed: boolean;
  ok: boolean;
  leftovers: string[];
};

const sum = (counts: Record<string, number | null>): number =>
  Object.values(counts).reduce<number>((total, n) => total + (n ?? 0), 0);

const logCounts = (
  log: (line: string) => void,
  title: string,
  counts: Record<string, number | null>,
) => {
  log(title);
  for (const [name, count] of Object.entries(counts)) {
    log(`  ${name}: ${count === null ? "(container not found)" : count}`);
  }
};

export const runWipe = async (deps: RunDeps): Promise<Summary> => {
  const { options, target, db, store, log, warn } = deps;

  for (const line of describeTarget(target)) {
    log(line);
  }
  log(`mode: ${options.execute ? "EXECUTE" : "dry run"}`);

  const blobsIncluded = !(
    SHARED_STORAGE_WITH_DEV.has(target.env) && !options.blobs
  );
  if (!blobsIncluded) {
    warn(
      "blobs skipped: local shares its storage account with dev (use --blobs to include them)",
    );
  }

  const scope = await db.classify();
  for (const table of scope.unlisted) {
    warn(`unlisted table, not known to the tool: ${tableKey(table)}`);
  }
  if (scope.missing.length > 0) {
    log(`not present, skipped: ${scope.missing.map(tableKey).join(", ")}`);
  }

  const tablesBefore = await db.count(scope.wipe);
  const jobsBefore = await db.jobsByState();
  const blobsBefore: BlobCounts = blobsIncluded
    ? await countBlobs(deps.store, deps.containers)
    : {};

  logCounts(log, "tables:", tablesBefore);
  logCounts(log, "jobs by state:", jobsBefore);
  if (blobsIncluded) {
    logCounts(log, "blobs:", blobsBefore);
  }

  if (!options.execute) {
    deps.records.write(
      createRecord(target, deps.now, tablesBefore, blobsBefore),
    );
    log("dry run: nothing was deleted");
    return { executed: false, ok: true, leftovers: [] };
  }

  // Every guard runs before the first delete.
  if (scope.unlisted.length > 0 && !options.allowUnlisted) {
    throw new AbortRun(
      "there are tables the tool does not know (see above); review them or use --allow-unlisted",
    );
  }

  const activity = await db.activity();
  if (activity.activeJobs > 0 || activity.recentSessions > 0) {
    const message = `the application seems to be running (active jobs: ${activity.activeJobs}, sessions in the last 15 minutes: ${activity.recentSessions})`;
    if (target.env === "local" || options.force) {
      warn(message);
    } else {
      throw new AbortRun(`${message}; stop it first or use --force`);
    }
  }

  if (target.env === "pro") {
    if (!isRecordValid(deps.records.read("pro"), target, deps.now)) {
      throw new AbortRun(
        "no recent dry run for this target; run without --execute first",
      );
    }
    if (!deps.interactive) {
      throw new AbortRun(
        "pro needs an interactive terminal for the confirmation",
      );
    }
    const answer = await deps.confirm(
      `This wipes ALL data in ${target.dbName}@${target.dbHost} and storage ${target.storageAccount}. Type "pro" to continue: `,
    );
    if (answer.trim() !== "pro") {
      throw new AbortRun("confirmation did not match, nothing was deleted");
    }
  }

  log("wiping database...");
  await db.wipe(scope.wipe);

  if (blobsIncluded) {
    log("wiping blobs...");
    const deleted = await deleteBlobs(store, deps.containers);
    logCounts(log, "blobs deleted:", deleted);
  }

  const tablesAfter = await db.count(scope.wipe);
  const blobsAfter: BlobCounts = blobsIncluded
    ? await countBlobs(store, deps.containers)
    : {};

  const leftovers = findLeftovers(tablesAfter, blobsAfter);

  logCounts(log, "tables after:", tablesAfter);
  if (blobsIncluded) {
    logCounts(log, "blobs after:", blobsAfter);
  }
  log(
    `before: ${sum(tablesBefore)} rows, ${sum(blobsBefore)} blobs; after: ${sum(tablesAfter)} rows, ${sum(blobsAfter)} blobs`,
  );

  if (leftovers.length > 0) {
    warn(`data left behind: ${leftovers.join(", ")}`);
    return { executed: true, ok: false, leftovers };
  }
  log("done: everything in scope is empty");
  return { executed: true, ok: true, leftovers: [] };
};
