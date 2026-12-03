// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import test from "node:test";
import assert from "node:assert/strict";
import { createDatabasePasswordProvider } from "./database-password.ts";

const MINUTE = 60 * 1000;

const setup = (lifetimes: number[]) => {
  let clock = 0;
  let calls = 0;
  const provider = createDatabasePasswordProvider(
    async () => {
      const lifetime = lifetimes[calls] ?? lifetimes.at(-1)!;
      calls += 1;
      return {
        token: `token-${calls}`,
        expiresOnTimestamp: clock + lifetime,
      };
    },
    () => clock,
    5 * MINUTE,
  );
  return {
    provider,
    calls: () => calls,
    advance: (ms: number) => {
      clock += ms;
    },
  };
};

test("reuses the token while it is valid", async () => {
  const { provider, calls, advance } = setup([60 * MINUTE]);

  assert.equal(await provider(), "token-1");
  advance(30 * MINUTE);
  assert.equal(await provider(), "token-1");
  assert.equal(calls(), 1);
});

test("asks for a new token when the old one is about to expire", async () => {
  const { provider, calls, advance } = setup([60 * MINUTE]);

  await provider();
  advance(56 * MINUTE);

  assert.equal(await provider(), "token-2");
  assert.equal(calls(), 2);
});

test("asks for a new token after the old one expired", async () => {
  const { provider, advance } = setup([10 * MINUTE]);

  await provider();
  advance(24 * 60 * MINUTE);

  assert.equal(await provider(), "token-2");
});

test("concurrent connections share one token request", async () => {
  const { provider, calls } = setup([60 * MINUTE]);

  const passwords = await Promise.all([provider(), provider(), provider()]);

  assert.deepEqual(passwords, ["token-1", "token-1", "token-1"]);
  assert.equal(calls(), 1);
});

test("a failure reaches the caller and the next call retries", async () => {
  let attempts = 0;
  const provider = createDatabasePasswordProvider(async () => {
    attempts += 1;
    if (attempts === 1) {
      throw new Error("identity endpoint unavailable");
    }
    return { token: "token-ok", expiresOnTimestamp: Date.now() + 3600_000 };
  });

  await assert.rejects(provider(), /identity endpoint unavailable/);
  assert.equal(await provider(), "token-ok");
});
