// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { LEGAL_SLUGS, latestVersion } from "./config.js";
import type { LegalConfig, LegalSlug } from "./config.js";

export const LEGAL_ERROR_CODES = {
  missing: "LEGAL_ACCEPTANCE_MISSING",
  invalid: "LEGAL_ACCEPTANCE_INVALID",
  unknownDocument: "LEGAL_DOCUMENT_UNKNOWN",
  versionNotCurrent: "LEGAL_VERSION_NOT_CURRENT",
  idTokenNotSupported: "LEGAL_ID_TOKEN_NOT_SUPPORTED",
} as const;

export type LegalAcceptedEntry = { slug: LegalSlug; version: string };

export type LegalValidationResult =
  | { ok: true; documents: LegalAcceptedEntry[] }
  | { ok: false; code: string; message: string };

const fail = (code: string, message: string): LegalValidationResult => ({
  ok: false,
  code,
  message,
});

const isLegalSlug = (value: string): value is LegalSlug =>
  (LEGAL_SLUGS as readonly string[]).includes(value);

// Validates a client-supplied `accepted` list. The input is untrusted: only
// the normalised result is returned. Every slug in `required` must be present
// at its latest version; other known slugs may be present, also at their
// latest version.
export const validateAccepted = (
  config: LegalConfig,
  input: unknown,
  required: readonly LegalSlug[],
): LegalValidationResult => {
  if (input === undefined || input === null) {
    return fail(
      LEGAL_ERROR_CODES.missing,
      "The Terms and the Privacy Policy must be accepted",
    );
  }

  if (!Array.isArray(input)) {
    return fail(
      LEGAL_ERROR_CODES.invalid,
      "accepted must be a list of { slug, version }",
    );
  }

  const documents: LegalAcceptedEntry[] = [];
  const seen = new Set<string>();

  for (const entry of input) {
    const { slug, version } = (entry ?? {}) as Record<string, unknown>;

    if (typeof slug !== "string" || typeof version !== "string") {
      return fail(
        LEGAL_ERROR_CODES.invalid,
        "accepted must be a list of { slug, version }",
      );
    }
    if (!isLegalSlug(slug)) {
      return fail(
        LEGAL_ERROR_CODES.unknownDocument,
        `The document "${slug}" is not known`,
      );
    }
    if (seen.has(slug)) {
      return fail(
        LEGAL_ERROR_CODES.invalid,
        `The document "${slug}" appears more than once`,
      );
    }
    seen.add(slug);

    if (version !== latestVersion(config, slug)) {
      return fail(
        LEGAL_ERROR_CODES.versionNotCurrent,
        `The version "${version}" of "${slug}" is not the current one`,
      );
    }

    documents.push({ slug, version });
  }

  const missing = required.filter((slug) => !seen.has(slug));
  if (missing.length > 0) {
    return fail(
      LEGAL_ERROR_CODES.missing,
      `These documents must be accepted: ${missing.join(", ")}`,
    );
  }

  return { ok: true, documents };
};
