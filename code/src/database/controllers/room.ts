// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { Op, Sequelize, Transaction } from "sequelize";
import { RoomUserModel } from "../models/room-user.js";
import {
  RoomAttributes,
  RoomModel,
  RoomIdentifier,
  RoomKind,
} from "../models/room.js";
import { PageModel } from "../models/page.js";

export const ROOM_SORT_FIELDS = ["createdAt", "updatedAt", "name"] as const;
export type RoomSortField = (typeof ROOM_SORT_FIELDS)[number];
export type RoomSortOrder = "asc" | "desc";

export const getRooms = async (
  {
    userId,
    name,
    kind,
    status,
  }: {
    userId: string;
    name?: string;
    kind?: RoomKind;
    status?: string;
  },
  {
    limit = 20,
    offset = 0,
    sort = "createdAt",
    order = "desc",
  }: {
    limit?: number;
    offset?: number;
    sort?: RoomSortField;
    order?: RoomSortOrder;
  },
): Promise<RoomModel[]> => {
  return RoomModel.findAll({
    include: [
      {
        model: RoomUserModel,
        required: true,
        subQuery: true,
        where: {
          userId,
        },
        attributes: ["userId", "role"],
      },
    ],
    where: {
      ...(name && { name: { [Op.iLike]: `%${name}%` } }),
      ...(status && { status }),
      ...(kind && { kind }),
    },
    order: [
      [sort, order.toUpperCase()],
      ["roomId", "ASC"],
    ],
    attributes: {
      include: [
        "roomId",
        "status",
        "kind",
        "name",
        [
          Sequelize.literal(`(
          SELECT COUNT(*)
          FROM weavejs_page pm
          WHERE pm."roomId" = "RoomModel"."roomId" AND pm.status = 'active'
        )`),
          "pages",
        ],
        "createdAt",
        "updatedAt",
      ],
    },
    limit,
    offset,
  });
};

export const getTotalRooms = async ({
  userId,
  name,
  kind,
  status,
}: {
  userId: string;
  name?: string;
  kind?: RoomKind;
  status?: string;
}): Promise<number> => {
  return RoomModel.count({
    include: [
      {
        model: RoomUserModel,
        required: true,
        subQuery: true,
        where: {
          userId,
        },
        attributes: ["userId", "role"],
      },
    ],
    where: {
      ...(name && { name: { [Op.iLike]: `%${name}%` } }),
      ...(status && { status }),
      ...(kind && { kind }),
    },
  });
};

export const getRoom = async ({
  roomId,
}: RoomIdentifier): Promise<RoomModel | null> => {
  const page = await RoomModel.findOne({
    include: [
      {
        model: PageModel,
        attributes: [],
        required: false,
      },
    ],
    where: {
      roomId,
    },
    attributes: [
      "roomId",
      "status",
      "kind",
      "name",
      [
        Sequelize.literal(`(
          SELECT COUNT(*)
          FROM weavejs_page pm
          WHERE pm."roomId" = "RoomModel"."roomId" AND pm.status = 'active'
        )`),
        "pages",
      ],
      "createdAt",
      "updatedAt",
    ],
  });
  return page;
};

export const createRoom = async (
  roomData: RoomAttributes,
  { transaction }: { transaction?: Transaction } = {},
): Promise<RoomModel> => {
  const newRoom = await RoomModel.create(roomData, { transaction });

  return newRoom;
};

export const updateRoom = async (
  { roomId }: RoomIdentifier,
  roomData: Partial<RoomAttributes>,
): Promise<number> => {
  const affected = await RoomModel.update(roomData, {
    where: {
      roomId,
    },
  });

  return affected[0];
};

export const deleteRoom = async ({
  roomId,
}: RoomIdentifier): Promise<number> => {
  const affected = await RoomModel.destroy({
    where: {
      roomId,
    },
  });

  return affected;
};

export const listOwnedRooms = async (
  userId: string,
): Promise<{ roomId: string; name: string }[]> => {
  const rooms = await RoomModel.findAll({
    include: [
      {
        model: RoomUserModel,
        required: true,
        attributes: [],
        where: { userId, role: "owner" },
      },
    ],
    attributes: ["roomId", "name"],
    order: [
      ["createdAt", "ASC"],
      ["roomId", "ASC"],
    ],
  });

  return rooms.map((room) => ({ roomId: room.roomId, name: room.name }));
};
