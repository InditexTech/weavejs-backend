// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { randomUUID } from "node:crypto";
import { Transaction } from "sequelize";
import {
  LegalAcceptanceAction,
  LegalAcceptanceAttributes,
  LegalAcceptanceModel,
} from "../models/legal-acceptance.js";

export type LegalAcceptanceInput = {
  documentSlug: string;
  documentVersion: string;
};

// One INSERT ... ON CONFLICT DO NOTHING for all documents, inside a
// transaction (the caller's, or one opened here): existing (user, slug,
// version) rows are kept and never duplicated, and a failure leaves no rows.
export const createLegalAcceptances = async (
  userId: string,
  action: LegalAcceptanceAction,
  documents: LegalAcceptanceInput[],
  { transaction }: { transaction?: Transaction } = {},
): Promise<void> => {
  if (documents.length === 0) {
    return;
  }

  const rows = documents.map((document) => ({
    id: randomUUID(),
    userId,
    action,
    documentSlug: document.documentSlug,
    documentVersion: document.documentVersion,
  }));

  if (transaction) {
    await LegalAcceptanceModel.bulkCreate(rows, {
      ignoreDuplicates: true,
      transaction,
    });
    return;
  }

  await LegalAcceptanceModel.sequelize!.transaction(async (own) => {
    await LegalAcceptanceModel.bulkCreate(rows, {
      ignoreDuplicates: true,
      transaction: own,
    });
  });
};

export const listLegalAcceptancesByUser = async (
  userId: string,
): Promise<LegalAcceptanceAttributes[]> => {
  const rows = await LegalAcceptanceModel.findAll({
    where: { userId },
    order: [["acceptedAt", "ASC"]],
  });

  return rows.map((row) => row.get({ plain: true }));
};

export const hasLegalAcceptances = async (userId: string): Promise<boolean> => {
  const row = await LegalAcceptanceModel.findOne({
    attributes: ["id"],
    where: { userId },
  });

  return row !== null;
};
