// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { getOAuthState } from "better-auth/api";
import {
  createLegalAcceptances,
  hasLegalAcceptances,
} from "@/database/controllers/legal-acceptance.js";
import { getLogger } from "@/logger/logger.js";
import { getLegalConfig } from "./config.js";
import type { LegalConfig } from "./config.js";
import { DELETE_ACCOUNT_INTENT } from "./sign-in.js";

export const OAUTH_CALLBACK_PATH = "/callback/:id";

export type LegalSessionData = Record<string, unknown> & { userId?: string };

export type LegalSessionDeps = {
  getConfig: () => LegalConfig;
  getState: () => Promise<{
    serverContext?: Record<string, unknown>;
  } | null>;
  save: (
    userId: string,
    documents: { documentSlug: string; documentVersion: string }[],
  ) => Promise<void>;
  hasAcceptance: (userId: string) => Promise<boolean>;
  logError: (message: string, error?: unknown) => void;
};

const defaultDeps: LegalSessionDeps = {
  getConfig: getLegalConfig,
  getState: getOAuthState as LegalSessionDeps["getState"],
  save: (userId, documents) =>
    createLegalAcceptances(userId, "accept", documents),
  hasAcceptance: hasLegalAcceptances,
  logError: (message, error) =>
    getLogger()
      .child({ module: "legal-acceptance" })
      .error({ err: error }, message),
};

const readAccepted = (
  serverContext: Record<string, unknown> | undefined,
): { documentSlug: string; documentVersion: string }[] | null => {
  const accepted = serverContext?.legalAccepted;
  if (!Array.isArray(accepted) || accepted.length === 0) {
    return null;
  }

  const documents: { documentSlug: string; documentVersion: string }[] = [];
  for (const entry of accepted) {
    const { slug, version } = (entry ?? {}) as Record<string, unknown>;
    if (typeof slug !== "string" || typeof version !== "string") {
      return null;
    }
    documents.push({ documentSlug: slug, documentVersion: version });
  }
  return documents;
};

// Runs before a session is created. On the OAuth callback it writes the
// acceptance rows for the user and refuses the session (returns false) when
// the validated values are missing or the rows cannot be written.
export const legalSessionBefore = async (
  session: LegalSessionData,
  ctx: { path?: string } | null | undefined,
  deps: LegalSessionDeps = defaultDeps,
): Promise<boolean> => {
  const config = deps.getConfig();
  if (!config.required || ctx?.path !== OAUTH_CALLBACK_PATH) {
    return true;
  }

  const userId = session.userId;
  const state = await deps.getState();
  const documents = readAccepted(state?.serverContext);

  // Re-authentication to delete the account: a user that accepted something
  // before may sign in without the documents, and nothing is written. A user
  // that never accepted gets no session, so no account skips the acceptance.
  if (
    documents === null &&
    state?.serverContext?.legalIntent === DELETE_ACCOUNT_INTENT
  ) {
    if (typeof userId !== "string") {
      deps.logError("Refusing session: no user for the delete intent");
      return false;
    }
    try {
      if (await deps.hasAcceptance(userId)) {
        return true;
      }
    } catch (error) {
      deps.logError("Refusing session: acceptance could not be read", error);
      return false;
    }
    deps.logError("Refusing session: delete intent without prior acceptance");
    return false;
  }

  if (typeof userId !== "string" || documents === null) {
    deps.logError("Refusing session: no validated legal acceptance in state");
    return false;
  }

  try {
    await deps.save(userId, documents);
  } catch (error) {
    deps.logError(
      "Refusing session: legal acceptance could not be saved",
      error,
    );
    return false;
  }

  return true;
};
