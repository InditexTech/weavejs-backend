// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import type { ContainerNames } from "@/actions/room-retention/config.js";
import type { BlobStore } from "@/actions/room-retention/sweep.js";
import type { BlobOwners } from "./deleteUserData.js";

export type BlobCleanupResult = { deleted: number; failed: number };

const IMAGE_FALLBACK_SUFFIX = "-image-fallback";

// Deletes the blobs that belong to deleted rooms, pages and presentation modes.
// The names follow the layout the retention sweep reads (see containers.ts):
//  - rooms container: <pageId>, <pageId>-image-fallback (legacy: <roomId>)
//  - room thumbnails: <roomId>
//  - the other room containers: <roomId>/...
//  - presentation images: <presentationModeId>/...
// Every operation is isolated: a failure is counted and does not stop the rest.
export const deleteRoomBlobs = async (
  store: BlobStore,
  containers: ContainerNames,
  owners: BlobOwners,
  log: (message: string, error?: unknown) => void = () => {},
): Promise<BlobCleanupResult> => {
  const result: BlobCleanupResult = { deleted: 0, failed: 0 };

  const remove = async (container: string, name: string) => {
    try {
      await store.delete(container, name);
      result.deleted++;
    } catch (error) {
      result.failed++;
      log(`blob delete failed in ${container}`, error);
    }
  };

  const removeByPrefix = async (container: string, owner: string) => {
    const names: string[] = [];
    try {
      for await (const blob of store.list(container, `${owner}/`)) {
        names.push(blob.name);
      }
    } catch (error) {
      result.failed++;
      log(`blob listing failed in ${container}`, error);
      return;
    }
    for (const name of names) {
      await remove(container, name);
    }
  };

  const roomPrefixed = [
    containers.images,
    containers.videos,
    containers.generatedImages,
    containers.exportedImages,
    containers.exportedPdf,
    containers.pagesThumbnails,
    containers.templatesImages,
    containers.standaloneImages,
    containers.standaloneInstanceImageData,
  ];

  for (const roomId of owners.roomIds) {
    await remove(containers.roomsThumbnails, roomId);
    await remove(containers.rooms, roomId);
    await remove(containers.rooms, `${roomId}${IMAGE_FALLBACK_SUFFIX}`);
    for (const container of roomPrefixed) {
      await removeByPrefix(container, roomId);
    }
  }

  for (const pageId of owners.pageIds) {
    await remove(containers.rooms, pageId);
    await remove(containers.rooms, `${pageId}${IMAGE_FALLBACK_SUFFIX}`);
  }

  for (const presentationModeId of owners.presentationModeIds) {
    await removeByPrefix(containers.presentationImages, presentationModeId);
  }

  return result;
};

// Starts the cleanup without making the caller wait for it. It never rejects:
// whatever is left is removed later by the retention blob sweep.
export const startRoomBlobCleanup = (
  store: BlobStore,
  containers: ContainerNames,
  owners: BlobOwners,
  log: (message: string, error?: unknown) => void,
): Promise<BlobCleanupResult> =>
  deleteRoomBlobs(store, containers, owners, log).catch((error) => {
    log("blob cleanup failed", error);
    return { deleted: 0, failed: 1 };
  });
