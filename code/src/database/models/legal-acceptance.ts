// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { DataTypes, Model, Optional, Sequelize } from "sequelize";

export type LegalAcceptanceAction = "accept" | "reaccept";

export type LegalAcceptanceAttributes = {
  id: string;
  userId: string;
  documentSlug: string;
  documentVersion: string;
  action: LegalAcceptanceAction;
  acceptedAt: Date;
};

export type LegalAcceptanceCreationAttributes = Optional<
  LegalAcceptanceAttributes,
  "acceptedAt"
>;

export class LegalAcceptanceModel
  extends Model<LegalAcceptanceAttributes, LegalAcceptanceCreationAttributes>
  implements LegalAcceptanceAttributes
{
  declare id: string;
  declare userId: string;
  declare documentSlug: string;
  declare documentVersion: string;
  declare action: LegalAcceptanceAction;
  declare acceptedAt: Date;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

// Deliberately has no association to users: records outlive the account.
export const defineLegalAcceptanceModel = (sequelize: Sequelize) => {
  LegalAcceptanceModel.init(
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
      documentSlug: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      documentVersion: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      action: {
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
      tableName: "weavejs_legal_acceptance",
      timestamps: true,
      sequelize,
    },
  );
};
