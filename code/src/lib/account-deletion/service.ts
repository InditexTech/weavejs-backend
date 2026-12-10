// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { randomUUID } from "node:crypto";
import type { BlobCleanupResult } from "./deleteRoomBlobs.js";
import type { BlobOwners, DeleteUserDataResult } from "./deleteUserData.js";

// A session older than this answers SESSION_EXPIRED on account deletion.
export const SESSION_FRESH_AGE_SECONDS = 300;

export type AuditLog = {
  info: (fields: Record<string, unknown>, message: string) => void;
  error: (fields: Record<string, unknown>, message: string) => void;
};

export type AccountDeletionDeps = {
  deleteData: (userId: string) => Promise<DeleteUserDataResult>;
  startBlobCleanup: (owners: BlobOwners) => Promise<BlobCleanupResult>;
  log: AuditLog;
  newEventId?: () => string;
};

type DeleteUserOptions = {
  enabled: true;
  beforeDelete: (user: { id: string }) => Promise<void>;
  afterDelete: (user: { id: string }) => Promise<void>;
};

// Only names and counts are logged, never the user id, name, email, room
// names or the message of an error, which can carry values of the user.
export class AccountDeletionError extends Error {
  constructor(reason: string) {
    super(`Account data erasure failed (${reason})`);
    this.name = "AccountDeletionError";
  }
}

const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : "UnknownError";

// Options of better-auth `user.deleteUser`. beforeDelete erases the
// application data in one transaction before better-auth deletes the user, so
// a failure leaves the user in place and the request can be repeated.
export const createDeleteUserOptions = (
  deps: AccountDeletionDeps,
): DeleteUserOptions => {
  const newEventId = deps.newEventId ?? randomUUID;
  const events = new WeakMap<object, { eventId: string; rooms: number }>();

  return {
    enabled: true,

    async beforeDelete(user) {
      const eventId = newEventId();
      deps.log.info({ eventId }, "account deletion started");

      let result: DeleteUserDataResult;
      try {
        result = await deps.deleteData(user.id);
      } catch (error) {
        deps.log.error(
          { eventId, error: errorName(error) },
          "account deletion failed",
        );
        // better-auth logs what is thrown, so a sanitized error is rethrown.
        throw new AccountDeletionError(errorName(error));
      }

      events.set(user, { eventId, rooms: result.roomsDeleted });
      deps.log.info(
        {
          eventId,
          roomsDeleted: result.roomsDeleted,
          membershipsRemoved: result.membershipsRemoved,
        },
        "account data erased",
      );

      void deps.startBlobCleanup(result.owners).then(
        (blobs) =>
          deps.log.info(
            { eventId, blobsDeleted: blobs.deleted, blobsFailed: blobs.failed },
            "account blob cleanup finished",
          ),
        (error) =>
          deps.log.error(
            { eventId, error: errorName(error) },
            "account blob cleanup failed",
          ),
      );
    },

    async afterDelete(user) {
      const event = events.get(user);
      deps.log.info(
        { eventId: event?.eventId ?? newEventId() },
        "account deletion completed",
      );
    },
  };
};
