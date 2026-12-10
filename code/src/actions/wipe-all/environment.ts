// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { AbortRun } from "../room-retention/errors.js";
import { ENV_FILES, ENV_NAMES, type Env, type EnvName } from "./targets.js";

export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

export type Options = {
  env: EnvName;
  execute: boolean;
  blobs: boolean;
  force: boolean;
  allowUnlisted: boolean;
};

export const USAGE = `Usage: npm run wipe:all -- --env <local|dev|pro> [--execute] [options]

  --env <name>      environment to wipe (required)
  --execute         delete for real; without it only counts are reported
  --blobs           also wipe blobs for local (shared with dev, skipped by default)
  --force           continue although the application seems to be running
  --allow-unlisted  continue although there are tables the tool does not know`;

export const parseOptions = (argv: readonly string[]): Options => {
  const options = {
    execute: false,
    blobs: false,
    force: false,
    allowUnlisted: false,
  };
  let env: string | undefined;

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === "--env") {
      env = argv[++index];
    } else if (arg.startsWith("--env=")) {
      env = arg.slice("--env=".length);
    } else if (arg === "--execute") {
      options.execute = true;
    } else if (arg === "--blobs") {
      options.blobs = true;
    } else if (arg === "--force") {
      options.force = true;
    } else if (arg === "--allow-unlisted") {
      options.allowUnlisted = true;
    } else {
      throw new UsageError(`unknown argument "${arg}"`);
    }
  }

  if (!env) {
    throw new UsageError("--env is required");
  }
  if (!(ENV_NAMES as readonly string[]).includes(env)) {
    throw new UsageError(
      `unknown environment "${env}", use one of ${ENV_NAMES.join(", ")}`,
    );
  }

  return { ...options, env: env as EnvName };
};

// Only the values in the mapped file are used. The shell environment is
// ignored on purpose, so a variable exported for another environment cannot
// leak into the run.
export const loadEnvironment = (
  envName: EnvName,
  shell: Env = process.env,
  cwd: string = process.cwd(),
): Env => {
  const file = path.resolve(cwd, ENV_FILES[envName]);

  if (shell.ENV_FILE && path.resolve(cwd, shell.ENV_FILE) !== file) {
    throw new AbortRun(
      `ENV_FILE points to ${shell.ENV_FILE} but ${envName} uses ${ENV_FILES[envName]}`,
    );
  }
  if (!fs.existsSync(file)) {
    throw new AbortRun(`${ENV_FILES[envName]} does not exist`);
  }

  return dotenv.parse(fs.readFileSync(file));
};
