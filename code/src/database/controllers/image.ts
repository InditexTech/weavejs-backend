// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { Op } from "sequelize";
import {
  ImageAttributes,
  ImageIdentifier,
  ImageModel,
} from "../models/image.js";

export const getRoomImages = async (
  {
    roomId,
    since,
    includeVersions = false,
  }: {
    roomId: string;
    since?: Date;
    includeVersions?: boolean;
  },
  {
    limit = 20,
    offset = 0,
  }: {
    limit?: number;
    offset?: number;
  }
): Promise<ImageModel[]> => {
  return ImageModel.findAll({
    where: {
      roomId,
      ...(since && { updatedAt: { [Op.gte]: since } }),
      ...(!includeVersions && { parentImageId: null }),
    },
    order: [["updatedAt", "DESC"]],
    attributes: [
      "roomId",
      "imageId",
      "status",
      "operation",
      "mimeType",
      "fileName",
      "width",
      "height",
      "aspectRatio",
      "fileName",
      "removalJobId",
      "removalStatus",
      "parentImageId",
      "createdAt",
      "updatedAt",
    ],
    limit,
    offset,
  });
};

export const getTotalRoomImages = async ({
  roomId,
  since,
  includeVersions = false,
}: {
  roomId: string;
  since?: Date;
  includeVersions?: boolean;
}): Promise<number> => {
  return ImageModel.count({
    where: {
      roomId,
      ...(since && { updatedAt: { [Op.gte]: since } }),
      ...(!includeVersions && { parentImageId: null }),
    },
  });
};

export const getImage = async ({
  roomId,
  imageId,
}: ImageIdentifier): Promise<ImageModel | null> => {
  const image = await ImageModel.findOne({
    where: {
      roomId,
      imageId,
    },
    attributes: [
      "roomId",
      "imageId",
      "status",
      "operation",
      "mimeType",
      "fileName",
      "width",
      "height",
      "aspectRatio",
      "removalJobId",
      "removalStatus",
      "parentImageId",
      "createdAt",
      "updatedAt",
    ],
  });
  return image;
};

export const createImage = async (
  imageData: ImageAttributes
): Promise<ImageModel> => {
  const newImage = await ImageModel.create(imageData);

  return newImage;
};

export const updateImage = async (
  { roomId, imageId }: ImageIdentifier,
  imageData: Partial<ImageAttributes>
): Promise<number> => {
  const affected = await ImageModel.update(imageData, {
    where: {
      roomId,
      imageId,
    },
  });

  return affected[0];
};

export const deleteImage = async ({
  roomId,
  imageId,
}: ImageIdentifier): Promise<number> => {
  const affected = await ImageModel.destroy({
    where: {
      roomId,
      imageId,
    },
  });

  return affected;
};
