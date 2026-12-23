// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

// One-off wipe of all data of an environment: database rows, blobs and queued
// jobs. The schema, the migration history and the configuration are kept.
//
//   npm run wipe:all -- --env <local|dev|pro>             (dry run)
//   npm run wipe:all -- --env <local|dev|pro> --execute   (deletes)
//
// See README.md in this folder before running it.

import readline from "node:readline/promises";
import { createBlobStore } from "../room-retention/blobStore.js";
import { buildPoolConfig } from "../room-retention/database.js";
import { AbortRun } from "../room-retention/errors.js";
import { createLogger } from "../room-retention/logger.js";
import { Pool } from "pg";
import { containerList, storageSettings } from "./blobs.js";
import { createWipeDb } from "./database.js";
import { createFileRecordStore } from "./dryRunRecord.js";
import {
  loadEnvironment,
  parseOptions,
  USAGE,
  UsageError,
} from "./environment.js";
import { runWipe } from "./run.js";
import { resolveTarget } from "./targets.js";

const logger = createLogger();

const describeError = (error: unknown): string => {
  if (!(error instanceof Error)) {
    return String(error);
  }
  const { code, statusCode } = error as {
    code?: unknown;
    statusCode?: unknown;
  };
  const details = [
    code !== undefined ? `code=${String(code)}` : "",
    statusCode !== undefined ? `status=${String(statusCode)}` : "",
  ].filter(Boolean);
  return details.length > 0
    ? `${error.message.split("\n")[0]} (${details.join(", ")})`
    : error.message;
};

const prompt = async (question: string): Promise<string> => {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
};

const main = async (): Promise<number> => {
  const options = parseOptions(process.argv.slice(2));
  const env = loadEnvironment(options.env);
  const target = resolveTarget(options.env, env);

  if (env.DATABASE_CLOUD_CREDENTIALS === "true") {
    throw new AbortRun(
      "DATABASE_CLOUD_CREDENTIALS=true is not supported by this tool",
    );
  }

  const pool = new Pool(buildPoolConfig(env));
  try {
    const summary = await runWipe({
      options,
      target,
      containers: containerList(env),
      db: createWipeDb(pool),
      store: createBlobStore(storageSettings(env)),
      records: createFileRecordStore(),
      confirm: prompt,
      interactive: Boolean(process.stdin.isTTY && process.stdout.isTTY),
      now: new Date(),
      log: logger.info,
      warn: logger.warn,
    });
    return summary.ok ? 0 : 1;
  } finally {
    await pool.end();
  }
};

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    if (error instanceof UsageError) {
      logger.error(error.message);
      console.error(USAGE);
      process.exit(2);
    }
    const message = describeError(error);
    logger.error(
      error instanceof AbortRun ? `aborted: ${message}` : `failed: ${message}`,
    );
    process.exit(1);
  });
