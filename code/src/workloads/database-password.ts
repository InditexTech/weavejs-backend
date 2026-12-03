// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import type { AccessToken } from "@azure/identity";

export const RENEW_TOKEN_THRESHOLD = 5 * 60 * 1000; // 5 minutes

// Returns a function that pg calls every time it opens a connection. The token
// is reused until it is about to expire, so a pool does not ask Azure for a new
// one on every connection. A failure is not cached: the error reaches the
// caller and the next connection tries again.
export const createDatabasePasswordProvider = (
  getToken: () => Promise<AccessToken>,
  now: () => number = Date.now,
  thresholdMs: number = RENEW_TOKEN_THRESHOLD,
) => {
  let cached: AccessToken | undefined;
  let pending: Promise<AccessToken> | undefined;

  const isFresh = (token: AccessToken) =>
    token.expiresOnTimestamp - thresholdMs > now();

  return async (): Promise<string> => {
    if (cached && isFresh(cached)) {
      return cached.token;
    }

    pending ??= getToken()
      .then((token) => {
        cached = token;
        return token;
      })
      .finally(() => {
        pending = undefined;
      });

    return (await pending).token;
  };
};
