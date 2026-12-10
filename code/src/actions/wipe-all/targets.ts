// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { AbortRun } from "../room-retention/errors.js";

export const ENV_NAMES = ["local", "dev", "pro"] as const;
export type EnvName = (typeof ENV_NAMES)[number];

export const ENV_FILES: Record<EnvName, string> = {
  local: ".env",
  dev: ".env.dev",
  pro: ".env.pro",
};

export const LOCAL_HOSTS: ReadonlySet<string> = new Set([
  "localhost",
  "127.0.0.1",
  "::1",
]);

// The env files are switched by hand, so the script does not trust them to
// point where their name says. Local and dev share the storage account.
export const TARGETS: Record<
  EnvName,
  { dbHosts: readonly string[] | "local"; storageAccount: string }
> = {
  local: { dbHosts: "local", storageAccount: "weavejsdevelop" },
  dev: {
    dbHosts: ["psql-weavejs-develop.postgres.database.azure.com"],
    storageAccount: "weavejsdevelop",
  },
  pro: {
    dbHosts: ["psql-weavejs-pro.postgres.database.azure.com"],
    storageAccount: "weavejspro",
  },
};

// Local uses the storage account of dev, so its blobs are not touched unless
// they are asked for.
export const SHARED_STORAGE_WITH_DEV: ReadonlySet<EnvName> = new Set(["local"]);

export type Env = Record<string, string | undefined>;

export type ResolvedTarget = {
  env: EnvName;
  dbHost: string;
  dbPort: string;
  dbName: string;
  storageAccount: string;
};

const parseConnectionStringAccount = (
  connectionString: string,
): string | undefined => {
  for (const part of connectionString.split(";")) {
    const index = part.indexOf("=");
    if (index !== -1 && part.slice(0, index).trim() === "AccountName") {
      return part.slice(index + 1).trim() || undefined;
    }
  }
  return undefined;
};

export const resolveStorageAccount = (env: Env): string => {
  const fromConnectionString = env.AZURE_STORAGE_CONNECTION_STRING?.trim()
    ? parseConnectionStringAccount(env.AZURE_STORAGE_CONNECTION_STRING)
    : undefined;
  const fromName = env.AZURE_STORAGE_ACCOUNT_NAME?.trim() || undefined;

  if (
    fromConnectionString &&
    fromName &&
    fromConnectionString.toLowerCase() !== fromName.toLowerCase()
  ) {
    throw new AbortRun(
      `storage settings disagree: connection string names "${fromConnectionString}" but AZURE_STORAGE_ACCOUNT_NAME is "${fromName}"`,
    );
  }

  const account = fromConnectionString ?? fromName;
  if (!account) {
    throw new AbortRun(
      "AZURE_STORAGE_CONNECTION_STRING or AZURE_STORAGE_ACCOUNT_NAME must name the storage account",
    );
  }
  return account.toLowerCase();
};

export const resolveTarget = (envName: EnvName, env: Env): ResolvedTarget => {
  const dbHost = env.DATABASE_HOST?.trim();
  const dbName = env.DATABASE_NAME?.trim();
  if (!dbHost || !dbName) {
    throw new AbortRun("DATABASE_HOST and DATABASE_NAME must be defined");
  }

  const target: ResolvedTarget = {
    env: envName,
    dbHost,
    dbPort: env.DATABASE_PORT?.trim() || "5432",
    dbName,
    storageAccount: resolveStorageAccount(env),
  };

  assertTargetMatches(target);
  return target;
};

export const assertTargetMatches = (target: ResolvedTarget): void => {
  const allowed = TARGETS[target.env];
  const host = target.dbHost.toLowerCase();

  if (allowed.dbHosts === "local") {
    if (!LOCAL_HOSTS.has(host)) {
      throw new AbortRun(
        `${target.env} needs a local database host, got "${target.dbHost}"`,
      );
    }
  } else if (LOCAL_HOSTS.has(host)) {
    throw new AbortRun(
      `${target.env} cannot use a local database host ("${target.dbHost}")`,
    );
  } else if (!allowed.dbHosts.includes(host)) {
    throw new AbortRun(
      `${target.env} does not accept database host "${target.dbHost}"`,
    );
  }

  if (target.storageAccount !== allowed.storageAccount) {
    throw new AbortRun(
      `${target.env} needs storage account "${allowed.storageAccount}", got "${target.storageAccount}"`,
    );
  }
};

export const describeTarget = (target: ResolvedTarget): string[] => [
  `environment: ${target.env}`,
  `database: ${target.dbName}@${target.dbHost}:${target.dbPort}`,
  `storage account: ${target.storageAccount}`,
];
