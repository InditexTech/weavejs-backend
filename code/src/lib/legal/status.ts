// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { LEGAL_SLUGS, latestVersion } from "./config.js";
import type { LegalConfig, LegalSlug } from "./config.js";

export type LegalPendingDocument = { slug: LegalSlug; version: string };

export type LegalStatus = {
  upToDate: boolean;
  pending: LegalPendingDocument[];
};

export type LegalAcceptedDocument = { slug: string; version: string };

// A slug is pending when the user has no accepted version of it that is still
// configured, or when the newest accepted version (by configured order) is
// older than the latest material version. Accepted versions that are no
// longer configured count as older than every configured version.
export const computeLegalStatus = (
  config: LegalConfig,
  accepted: LegalAcceptedDocument[],
): LegalStatus => {
  const pending: LegalPendingDocument[] = [];

  for (const slug of LEGAL_SLUGS) {
    const versions = config.documents[slug];
    const acceptedVersions = new Set(
      accepted.filter((a) => a.slug === slug).map((a) => a.version),
    );

    let newestAccepted = -1;
    let latestMaterial = -1;
    versions.forEach((entry, index) => {
      if (acceptedVersions.has(entry.version)) newestAccepted = index;
      if (entry.material) latestMaterial = index;
    });

    if (newestAccepted === -1 || newestAccepted < latestMaterial) {
      pending.push({ slug, version: latestVersion(config, slug) });
    }
  }

  return { upToDate: pending.length === 0, pending };
};
