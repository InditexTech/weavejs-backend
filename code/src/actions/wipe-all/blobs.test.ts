// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import test from "node:test";
import assert from "node:assert/strict";
import type { BlobInfo, BlobStore } from "../room-retention/sweep.ts";
import {
  containerList,
  countBlobs,
  deleteBlobs,
  storageSettings,
} from "./blobs.ts";

const memoryStore = (
  containers: Record<string, string[]>,
): BlobStore & { containers: Record<string, string[]> } => ({
  containers,
  containerExists: async (name) => name in containers,
  async *list(name): AsyncIterable<BlobInfo> {
    for (const blob of [...(containers[name] ?? [])]) {
      yield { name: blob };
    }
  },
  delete: async (name, blob) => {
    containers[name] = containers[name].filter((b) => b !== blob);
  },
});

const env = {
  AZURE_STORAGE_ROOMS_CONTAINER_NAME: "rooms",
  AZURE_STORAGE_IMAGES_CONTAINER_NAME: "images",
  AZURE_STORAGE_VIDEOS_CONTAINER_NAME: "videos",
};

test("all twelve containers are in scope", () => {
  assert.deepEqual(containerList(env).sort(), [
    "exported-images",
    "exported-pdf",
    "generated-images",
    "images",
    "pages-thumbnails",
    "presentation-images",
    "rooms",
    "rooms-thumbnails",
    "standalone-images",
    "standalone-instance-image-data",
    "templates-images",
    "videos",
  ]);
});

test("the three configured containers are required", () => {
  assert.throws(
    () => storageSettings({}),
    /AZURE_STORAGE_ROOMS_CONTAINER_NAME/,
  );
});

test("the generated images container can be overridden", () => {
  assert.ok(
    containerList({
      ...env,
      AZURE_STORAGE_GENERATED_IMAGES_CONTAINER_NAME: "gen",
    }).includes("gen"),
  );
});

test("counts blobs and marks missing containers", async () => {
  const store = memoryStore({ rooms: ["a", "b"], images: [] });
  assert.deepEqual(await countBlobs(store, ["rooms", "images", "videos"]), {
    rooms: 2,
    images: 0,
    videos: null,
  });
});

test("deletes every blob, skips missing containers and keeps the containers", async () => {
  const names = Array.from({ length: 50 }, (_, i) => `blob-${i}`);
  const store = memoryStore({ rooms: names, images: ["x/1", "x/2"] });

  const deleted = await deleteBlobs(store, ["rooms", "images", "videos"], 4);

  assert.deepEqual(deleted, { rooms: 50, images: 2 });
  assert.deepEqual(store.containers, { rooms: [], images: [] });
});

test("a failed delete rejects", async () => {
  const store = memoryStore({ rooms: ["a"] });
  store.delete = async () => {
    throw new Error("403");
  };
  await assert.rejects(() => deleteBlobs(store, ["rooms"]), /403/);
});
