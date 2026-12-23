// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

export const LEGAL_SLUGS = ["legal-notice", "privacy-policy"] as const;

export type LegalSlug = (typeof LEGAL_SLUGS)[number];

export type LegalDocumentVersion = {
  version: string;
  material: boolean;
};

export type LegalConfig = {
  required: boolean;
  documents: Record<LegalSlug, LegalDocumentVersion[]>;
};

const FALSE_VALUES = new Set(["false", "0", "no", "off"]);

const isLegalSlug = (value: string): value is LegalSlug =>
  (LEGAL_SLUGS as readonly string[]).includes(value);

const parseDocuments = (raw: string | undefined) => {
  if (raw === undefined || raw.trim() === "") {
    throw new Error(
      "must define the legal documents via LEGAL_DOCUMENTS env var (JSON) when LEGAL_ACCEPTANCE_REQUIRED is not false",
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("LEGAL_DOCUMENTS is not valid JSON");
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("LEGAL_DOCUMENTS must be an object keyed by document slug");
  }

  const entries = parsed as Record<string, unknown>;

  for (const slug of Object.keys(entries)) {
    if (!isLegalSlug(slug)) {
      throw new Error(`LEGAL_DOCUMENTS has an unknown slug "${slug}"`);
    }
  }

  const documents = {} as Record<LegalSlug, LegalDocumentVersion[]>;

  for (const slug of LEGAL_SLUGS) {
    const versions = entries[slug];
    if (!Array.isArray(versions) || versions.length === 0) {
      throw new Error(
        `LEGAL_DOCUMENTS must list at least one version for "${slug}"`,
      );
    }

    const seen = new Set<string>();
    documents[slug] = versions.map((entry: unknown) => {
      const { version, material } = (entry ?? {}) as Record<string, unknown>;
      if (typeof version !== "string" || version.trim() === "") {
        throw new Error(
          `LEGAL_DOCUMENTS "${slug}" has a version that is not a non-empty string`,
        );
      }
      if (typeof material !== "boolean") {
        throw new Error(
          `LEGAL_DOCUMENTS "${slug}" version "${version}" must set material to true or false`,
        );
      }
      if (seen.has(version)) {
        throw new Error(
          `LEGAL_DOCUMENTS "${slug}" has the duplicate version "${version}"`,
        );
      }
      seen.add(version);
      return { version, material };
    });
  }

  return documents;
};

export const parseLegalConfig = (
  env: Record<string, string | undefined>,
): LegalConfig => {
  const rawRequired = env.LEGAL_ACCEPTANCE_REQUIRED?.trim().toLowerCase();
  const required = rawRequired === undefined || !FALSE_VALUES.has(rawRequired);

  if (!required) {
    return {
      required,
      documents: { "legal-notice": [], "privacy-policy": [] },
    };
  }

  return { required, documents: parseDocuments(env.LEGAL_DOCUMENTS) };
};

export const assertLegalStartup = (
  config: LegalConfig,
  threadsEnabled: boolean,
) => {
  if (config.required && !threadsEnabled) {
    throw new Error(
      "legal acceptance enforcement requires the database layer (features.threads); enable it or set LEGAL_ACCEPTANCE_REQUIRED=false",
    );
  }
};

let cached: LegalConfig | null = null;

export const getLegalConfig = (): LegalConfig => {
  cached ??= parseLegalConfig(process.env);
  return cached;
};

export const resetLegalConfigCache = () => {
  cached = null;
};

export const latestVersion = (config: LegalConfig, slug: LegalSlug): string => {
  const versions = config.documents[slug];
  return versions[versions.length - 1].version;
};
