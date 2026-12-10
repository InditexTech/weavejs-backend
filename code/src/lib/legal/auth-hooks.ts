// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { createAuthMiddleware } from "better-auth/api";
import { legalSessionBefore } from "./session.js";
import { legalSignInBefore } from "./sign-in.js";

export const authBeforeHook = createAuthMiddleware(async (ctx) => {
  await legalSignInBefore(ctx);
});

// Writes the legal acceptance on the OAuth callback (refusing the session if
// it cannot) and keeps the existing rule of never storing IP or user agent.
export const sessionCreateBefore = async (
  session: Record<string, unknown>,
  ctx: { path?: string } | null,
) => {
  if (!(await legalSessionBefore(session, ctx))) {
    return false as const;
  }
  return { data: { ...session, ipAddress: null, userAgent: null } };
};
