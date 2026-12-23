// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { AbortRun } from "./errors.js";

export const assertRoomSafeguards = ({
  totalRooms,
  toDelete,
  maxRooms,
  refuseDeleteAll = false,
}: {
  totalRooms: number;
  toDelete: number;
  maxRooms: number;
  refuseDeleteAll?: boolean;
}): void => {
  if (totalRooms === 0) {
    throw new AbortRun("the database contains no rooms, aborting");
  }

  // Opt-in: deleting every room can be legitimate on a small database, but on
  // a larger one it usually means the protected lists are wrong.
  if (toDelete > 0 && toDelete === totalRooms && refuseDeleteAll) {
    throw new AbortRun(
      `all ${totalRooms} rooms would be deleted, check the protected lists, aborting`,
    );
  }

  if (toDelete > maxRooms) {
    throw new AbortRun(
      `${toDelete} rooms to delete exceed the limit of ${maxRooms}, aborting`,
    );
  }
};

export const assertBlobSafeguards = ({
  totalBlobs,
  toDelete,
  maxBlobs,
  maxPercent,
}: {
  totalBlobs: number;
  toDelete: number;
  maxBlobs: number;
  maxPercent: number;
}): void => {
  if (toDelete > maxBlobs) {
    throw new AbortRun(
      `${toDelete} blobs to delete exceed the limit of ${maxBlobs}, aborting`,
    );
  }

  if (totalBlobs > 0 && (toDelete / totalBlobs) * 100 > maxPercent) {
    throw new AbortRun(
      `${toDelete} of ${totalBlobs} blobs to delete exceed ${maxPercent}%, aborting`,
    );
  }
};
