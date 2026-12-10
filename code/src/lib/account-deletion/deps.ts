// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { createBlobStore } from "@/actions/room-retention/blobStore.js";
import {
  createSequelizeDb,
  storageFromAppConfig,
} from "@/actions/room-retention/sequelizeAdapter.js";
import type { BlobStore } from "@/actions/room-retention/sweep.js";
import { getServiceConfig } from "@/config/config.js";
import { getDatabaseInstance } from "@/database/database.js";
import { getLogger } from "@/logger/logger.js";
import { startRoomBlobCleanup } from "./deleteRoomBlobs.js";
import { deleteUserData } from "./deleteUserData.js";
import type { AccountDeletionDeps } from "./service.js";

// The database connection, storage settings and logger of the running
// backend, the same ones the room retention job uses.
export const createAccountDeletionDeps = (): AccountDeletionDeps => {
  const logger = getLogger().child({ module: "account-deletion" });
  let store: BlobStore | null = null;

  const getStorage = () =>
    storageFromAppConfig(
      getServiceConfig().storage,
      process.env.AZURE_STORAGE_GENERATED_IMAGES_CONTAINER_NAME,
    );

  return {
    deleteData: (userId) =>
      deleteUserData(createSequelizeDb(getDatabaseInstance()), userId),
    startBlobCleanup: (owners) => {
      const storage = getStorage();
      store ??= createBlobStore(storage);
      return startRoomBlobCleanup(
        store,
        storage.containers,
        owners,
        (message, error) =>
          logger.error(
            { error: error instanceof Error ? error.name : undefined },
            message,
          ),
      );
    },
    log: {
      info: (fields, message) => logger.info(fields, message),
      error: (fields, message) => logger.error(fields, message),
    },
  };
};
