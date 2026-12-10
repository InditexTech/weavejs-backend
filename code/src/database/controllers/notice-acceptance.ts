// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { Transaction } from "sequelize";
import {
  NoticeAcceptanceAttributes,
  NoticeAcceptanceCreationAttributes,
  NoticeAcceptanceModel,
} from "../models/notice-acceptance.js";

export const createNoticeAcceptance = async (
  data: NoticeAcceptanceCreationAttributes,
  { transaction }: { transaction?: Transaction } = {},
): Promise<NoticeAcceptanceAttributes> => {
  const notice = await NoticeAcceptanceModel.create(data, { transaction });

  return notice;
};
