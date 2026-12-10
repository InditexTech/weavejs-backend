// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import fs from "node:fs";
import path from "node:path";
import type { BlobCounts } from "./blobs.js";
import type { EnvName, ResolvedTarget } from "./targets.js";

export const RECORD_MAX_AGE_MINUTES = 60;

export type DryRunRecord = {
  env: EnvName;
  dbHost: string;
  dbPort: string;
  dbName: string;
  storageAccount: string;
  createdAt: string;
  tables: Record<string, number>;
  blobs: BlobCounts;
};

export interface RecordStore {
  write: (record: DryRunRecord) => void;
  read: (env: EnvName) => DryRunRecord | undefined;
}

export const createRecord = (
  target: ResolvedTarget,
  now: Date,
  tables: Record<string, number>,
  blobs: BlobCounts,
): DryRunRecord => ({
  env: target.env,
  dbHost: target.dbHost,
  dbPort: target.dbPort,
  dbName: target.dbName,
  storageAccount: target.storageAccount,
  createdAt: now.toISOString(),
  tables,
  blobs,
});

// A record is good for a real run only if it is recent and was made for the
// same database and storage account.
export const isRecordValid = (
  record: DryRunRecord | undefined,
  target: ResolvedTarget,
  now: Date,
  maxAgeMinutes: number = RECORD_MAX_AGE_MINUTES,
): boolean => {
  if (!record) {
    return false;
  }
  const ageMs = now.getTime() - new Date(record.createdAt).getTime();
  return (
    Number.isFinite(ageMs) &&
    ageMs >= 0 &&
    ageMs <= maxAgeMinutes * 60_000 &&
    record.env === target.env &&
    record.dbHost === target.dbHost &&
    record.dbPort === target.dbPort &&
    record.dbName === target.dbName &&
    record.storageAccount === target.storageAccount
  );
};

export const createFileRecordStore = (
  dir: string = path.resolve(process.cwd(), "temp", "wipe-all"),
): RecordStore => ({
  write: (record) => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, `${record.env}.json`),
      JSON.stringify(record, null, 2),
    );
  },
  read: (env) => {
    try {
      return JSON.parse(
        fs.readFileSync(path.join(dir, `${env}.json`), "utf8"),
      ) as DryRunRecord;
    } catch {
      return undefined;
    }
  },
});
