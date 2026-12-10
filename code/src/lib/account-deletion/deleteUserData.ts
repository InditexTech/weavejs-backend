// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import {
  assertKnownRoomTables,
  type TransactionalPool,
} from "@/actions/room-retention/database.js";
import { deleteRoomWithin } from "@/actions/room-retention/deleteRoom.js";

// Identifiers that name the blobs of the deleted rooms. They are read before
// the rows are deleted, because the blob names derive from them.
export type BlobOwners = {
  roomIds: string[];
  pageIds: string[];
  presentationModeIds: string[];
};

export type DeleteUserDataResult = {
  owners: BlobOwners;
  roomsDeleted: number;
  membershipsRemoved: number;
};

export class OwnedRoomLockedError extends Error {
  constructor() {
    super("An owned room is being deleted by another process");
    this.name = "OwnedRoomLockedError";
  }
}

// Erases the application data of a user in one transaction: every room where
// the user has the owner role (whatever its status or age) with all its rows,
// and the membership and access rows in the rooms of others. Authored content
// in rooms of others and the legal acceptance records are not touched. It is
// idempotent: a second run finds nothing to delete.
export const deleteUserData = async (
  db: TransactionalPool,
  userId: string,
): Promise<DeleteUserDataResult> => {
  const client = await db.connect();

  try {
    await client.query("BEGIN");

    await assertKnownRoomTables(client);

    const { rows: owned } = await client.query<{ roomId: string }>(
      `SELECT DISTINCT "roomId"
         FROM weavejs_room_user
        WHERE "userId" = $1 AND role = 'owner'`,
      [userId],
    );
    const roomIds = owned.map((row) => row.roomId);

    const { rows: pages } = await client.query<{ pageId: string }>(
      `SELECT "pageId" FROM weavejs_page WHERE "roomId" = ANY($1::text[])`,
      [roomIds],
    );
    const { rows: presentations } = await client.query<{ id: string | null }>(
      `SELECT metadata->>'presentationModeId' AS id
         FROM weavejs_task
        WHERE type = 'presentationMode' AND "roomId" = ANY($1::text[])`,
      [roomIds],
    );

    for (const roomId of roomIds) {
      if ((await deleteRoomWithin(client, roomId)) === "skipped") {
        throw new OwnedRoomLockedError();
      }
    }

    const { rows: memberships } = await client.query(
      `DELETE FROM weavejs_room_user WHERE "userId" = $1 RETURNING "roomId"`,
      [userId],
    );
    const { rows: accesses } = await client.query(
      `DELETE FROM weavejs_room_access WHERE "userId" = $1 RETURNING "roomId"`,
      [userId],
    );

    await client.query("COMMIT");

    return {
      owners: {
        roomIds,
        pageIds: pages.map((row) => row.pageId),
        presentationModeIds: presentations
          .map((row) => row.id)
          .filter((id): id is string => typeof id === "string" && id !== ""),
      },
      roomsDeleted: roomIds.length,
      membershipsRemoved: memberships.length + accesses.length,
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};
