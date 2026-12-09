// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { Sequelize, Model, DataTypes } from "sequelize";

export type NoticeAcceptanceAction = "create" | "join";

export type NoticeAcceptanceAttributes = {
  id: string;
  userId: string;
  roomId: string;
  action: NoticeAcceptanceAction;
  noticeVersion: string;
  acceptedAt: Date;
};

export type NoticeAcceptanceCreationAttributes = Omit<
  NoticeAcceptanceAttributes,
  "acceptedAt"
> &
  Partial<Pick<NoticeAcceptanceAttributes, "acceptedAt">>;

export class NoticeAcceptanceModel
  extends Model<NoticeAcceptanceAttributes, NoticeAcceptanceCreationAttributes>
  implements NoticeAcceptanceAttributes
{
  declare id: string;
  declare userId: string;
  declare roomId: string;
  declare action: NoticeAcceptanceAction;
  declare noticeVersion: string;
  declare acceptedAt: Date;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

// Deliberately has no association to rooms or users: records outlive both.
export const defineNoticeAcceptanceModel = async (sequelize: Sequelize) => {
  NoticeAcceptanceModel.init(
    {
      id: {
        type: DataTypes.STRING,
        primaryKey: true,
        allowNull: false,
      },
      userId: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      roomId: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      action: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      noticeVersion: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      acceptedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
      },
    },
    {
      tableName: "weavejs_notice_acceptance",
      timestamps: true,
      sequelize,
    },
  );
};
