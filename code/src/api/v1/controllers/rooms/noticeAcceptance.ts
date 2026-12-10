// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { NoticeConfig } from "@/config/notice.js";

export type NoticeAcceptanceCheck =
  | { ok: true; noticeVersion: string | null }
  | {
      ok: false;
      code: "NOTICE_NOT_ACCEPTED" | "NOTICE_VERSION_NOT_ACCEPTED";
      message: string;
    };

// Returns the version to record, or null when nothing must be recorded
// (enforcement off and no valid acknowledgement sent).
export const checkNoticeAcceptance = (
  body: unknown,
  config: NoticeConfig,
): NoticeAcceptanceCheck => {
  const { acceptedPersonalDataNotice, noticeVersion } = (body ?? {}) as {
    acceptedPersonalDataNotice?: unknown;
    noticeVersion?: unknown;
  };

  const accepted = acceptedPersonalDataNotice === true;
  const versionSent = noticeVersion !== undefined && noticeVersion !== null;
  const versionAccepted =
    typeof noticeVersion === "string" &&
    config.acceptedVersions.includes(noticeVersion);

  if (config.required && !accepted) {
    return {
      ok: false,
      code: "NOTICE_NOT_ACCEPTED",
      message:
        "The personal data notice must be accepted (acceptedPersonalDataNotice: true)",
    };
  }

  if (config.required && !versionSent) {
    return {
      ok: false,
      code: "NOTICE_NOT_ACCEPTED",
      message: "noticeVersion is required",
    };
  }

  if (versionSent && !versionAccepted) {
    return {
      ok: false,
      code: "NOTICE_VERSION_NOT_ACCEPTED",
      message: "The notice version is not accepted",
    };
  }

  return {
    ok: true,
    noticeVersion:
      accepted && versionAccepted ? (noticeVersion as string) : null,
  };
};
