// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import test from "node:test";
import assert from "node:assert/strict";
import { buildContainerNames } from "../../actions/room-retention/config.ts";
import type { BlobStore } from "../../actions/room-retention/sweep.ts";
import { deleteRoomBlobs, startRoomBlobCleanup } from "./deleteRoomBlobs.ts";

const containers = buildContainerNames({
  rooms: "rooms",
  images: "images",
  videos: "videos",
});

const memoryStore = (initial: Record<string, string[]>) => {
  const data = new Map(
    Object.entries(initial).map(([container, names]) => [
      container,
      new Set(names),
    ]),
  );
  const store: BlobStore = {
    containerExists: async (container) => data.has(container),
    async *list(container, prefix) {
      for (const name of [...(data.get(container) ?? [])]) {
        if (!prefix || name.startsWith(prefix)) {
          yield { name };
        }
      }
    },
    delete: async (container, name) => {
      data.get(container)?.delete(name);
    },
  };
  return { store, data };
};

const owners = {
  roomIds: ["r1"],
  pageIds: ["p1", "p2"],
  presentationModeIds: ["pm1"],
};

test("each container kind is cleaned by its own naming rule", async () => {
  const { store, data } = memoryStore({
    rooms: ["p1", "p1-image-fallback", "p2", "r1", "other-page"],
    "rooms-thumbnails": ["r1", "r2"],
    images: ["r1/a.png", "r1/b.png", "r2/a.png"],
    videos: ["r1/v.mp4", "r10/v.mp4"],
    "generated-images": ["r1/g.png"],
    "presentation-images": ["pm1/p1", "pm1/p2", "pm2/p1"],
  });

  const result = await deleteRoomBlobs(store, containers, owners);

  assert.deepEqual([...data.get("rooms")!], ["other-page"]);
  assert.deepEqual([...data.get("rooms-thumbnails")!], ["r2"]);
  assert.deepEqual([...data.get("images")!], ["r2/a.png"]);
  assert.deepEqual([...data.get("videos")!], ["r10/v.mp4"]);
  assert.deepEqual([...data.get("generated-images")!], []);
  assert.deepEqual([...data.get("presentation-images")!], ["pm2/p1"]);
  assert.equal(result.failed, 0);
  assert.ok(result.deleted > 0);
});

test("a failing operation is counted and the rest still run", async () => {
  const { store, data } = memoryStore({
    images: ["r1/a.png"],
    videos: ["r1/v.mp4"],
  });
  const failing: BlobStore = {
    ...store,
    delete: async (container, name) => {
      if (container === "images") {
        throw new Error("storage down");
      }
      return store.delete(container, name);
    },
  };
  const logs: string[] = [];

  const result = await deleteRoomBlobs(failing, containers, owners, (m) =>
    logs.push(m),
  );

  assert.ok(result.failed >= 1);
  assert.deepEqual([...data.get("videos")!], []);
  assert.deepEqual([...data.get("images")!], ["r1/a.png"]);
  assert.ok(logs.length >= 1);
});

test("a failing store never rejects the background cleanup", async () => {
  const broken: BlobStore = {
    containerExists: async () => {
      throw new Error("down");
    },
    // eslint-disable-next-line require-yield
    async *list() {
      throw new Error("down");
    },
    delete: async () => {
      throw new Error("down");
    },
  };
  const logs: string[] = [];

  const result = await startRoomBlobCleanup(broken, containers, owners, (m) =>
    logs.push(m),
  );

  assert.ok(result.failed > 0);
  assert.equal(result.deleted, 0);
  assert.ok(logs.length > 0);
});
