// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { buildContainerNames } from "../room-retention/config.js";
import type { BlobStore } from "../room-retention/sweep.js";
import type { Env } from "./targets.js";

const CONCURRENCY = 16;

export const storageSettings = (env: Env) => {
  const required = (name: string): string => {
    const value = env[name]?.trim();
    if (!value) {
      throw new Error(`${name} must be defined`);
    }
    return value;
  };

  return {
    accountName: env.AZURE_STORAGE_ACCOUNT_NAME?.trim() || undefined,
    connectionString: env.AZURE_STORAGE_CONNECTION_STRING?.trim() || undefined,
    containers: buildContainerNames(
      {
        rooms: required("AZURE_STORAGE_ROOMS_CONTAINER_NAME"),
        images: required("AZURE_STORAGE_IMAGES_CONTAINER_NAME"),
        videos: required("AZURE_STORAGE_VIDEOS_CONTAINER_NAME"),
      },
      env.AZURE_STORAGE_GENERATED_IMAGES_CONTAINER_NAME,
    ),
  };
};

export const containerList = (env: Env): string[] => [
  ...new Set(Object.values(storageSettings(env).containers)),
];

// null: the container does not exist.
export type BlobCounts = Record<string, number | null>;

export const countBlobs = async (
  store: BlobStore,
  containers: readonly string[],
): Promise<BlobCounts> => {
  const counts: BlobCounts = {};
  for (const container of containers) {
    if (!(await store.containerExists(container))) {
      counts[container] = null;
      continue;
    }
    let count = 0;
    const blobs = store.list(container)[Symbol.asyncIterator]();
    while (!(await blobs.next()).done) {
      count++;
    }
    counts[container] = count;
  }
  return counts;
};

// Deletes every blob but never the container itself.
export const deleteBlobs = async (
  store: BlobStore,
  containers: readonly string[],
  concurrency: number = CONCURRENCY,
): Promise<Record<string, number>> => {
  const deleted: Record<string, number> = {};

  for (const container of containers) {
    if (!(await store.containerExists(container))) {
      continue;
    }
    deleted[container] = 0;
    const running = new Set<Promise<void>>();

    for await (const blob of store.list(container)) {
      const task = store
        .delete(container, blob.name)
        .then(() => {
          deleted[container]++;
        })
        .finally(() => running.delete(task));
      running.add(task);
      if (running.size >= concurrency) {
        await Promise.race(running);
      }
    }
    await Promise.all(running);
  }

  return deleted;
};
