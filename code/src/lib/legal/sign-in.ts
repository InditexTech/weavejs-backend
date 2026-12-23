// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { APIError, addOAuthServerContext } from "better-auth/api";
import { LEGAL_SLUGS, getLegalConfig } from "./config.js";
import type { LegalConfig } from "./config.js";
import { LEGAL_ERROR_CODES, validateAccepted } from "./validation.js";

export const SIGN_IN_SOCIAL_PATH = "/sign-in/social";

// Re-authentication to delete the account. It is the only sign-in that does
// not carry the documents, because deleting must work while a re-acceptance is
// pending. It is carried to the callback as server-trusted context.
export const DELETE_ACCOUNT_INTENT = "delete-account";

export type LegalSignInContext = {
  path?: string;
  body?: {
    idToken?: unknown;
    additionalData?: { accepted?: unknown; intent?: unknown } | null;
  } | null;
};

export type LegalSignInDeps = {
  getConfig: () => LegalConfig;
  addServerContext: (values: Record<string, unknown>) => Promise<void>;
};

const defaultDeps: LegalSignInDeps = {
  getConfig: getLegalConfig,
  addServerContext: addOAuthServerContext,
};

// Runs before /sign-in/social. Validates the acceptance sent by the client and
// stores the normalised result as server-trusted OAuth context, so the callback
// never reads client-controlled values again.
export const legalSignInBefore = async (
  ctx: LegalSignInContext,
  deps: LegalSignInDeps = defaultDeps,
): Promise<void> => {
  if (ctx.path !== SIGN_IN_SOCIAL_PATH) {
    return;
  }

  const config = deps.getConfig();
  if (!config.required) {
    return;
  }

  // An id token creates the session without the provider redirect, so there
  // is no state to carry the acceptance and the check would be bypassed.
  if (ctx.body?.idToken) {
    throw new APIError("BAD_REQUEST", {
      code: LEGAL_ERROR_CODES.idTokenNotSupported,
      message: "Sign-in with an identity token is not supported",
    });
  }

  const additionalData = ctx.body?.additionalData;
  if (
    additionalData?.intent === DELETE_ACCOUNT_INTENT &&
    (additionalData.accepted === undefined || additionalData.accepted === null)
  ) {
    await deps.addServerContext({ legalIntent: DELETE_ACCOUNT_INTENT });
    return;
  }

  const result = validateAccepted(
    config,
    ctx.body?.additionalData?.accepted,
    LEGAL_SLUGS,
  );

  if (!result.ok) {
    throw new APIError("BAD_REQUEST", {
      code: result.code,
      message: result.message,
    });
  }

  await deps.addServerContext({ legalAccepted: result.documents });
};
