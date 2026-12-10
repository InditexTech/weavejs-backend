// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

export type NoticeConfig = {
  required: boolean;
  acceptedVersions: string[];
};

const FALSE_VALUES = new Set(["false", "0", "no", "off"]);

export const parseNoticeConfig = (
  env: Record<string, string | undefined>,
): NoticeConfig => {
  const rawRequired = env.NOTICE_ACCEPTANCE_REQUIRED?.trim().toLowerCase();
  const required = rawRequired === undefined || !FALSE_VALUES.has(rawRequired);

  const acceptedVersions = (env.NOTICE_VERSIONS_ACCEPTED ?? "")
    .split(",")
    .map((version) => version.trim())
    .filter(Boolean);

  if (required && acceptedVersions.length === 0) {
    throw new Error(
      "must define the accepted notice versions via NOTICE_VERSIONS_ACCEPTED env var (comma-separated) when NOTICE_ACCEPTANCE_REQUIRED is not false",
    );
  }

  return { required, acceptedVersions };
};

let cached: NoticeConfig | null = null;

export const getNoticeConfig = (): NoticeConfig => {
  cached ??= parseNoticeConfig(process.env);
  return cached;
};
