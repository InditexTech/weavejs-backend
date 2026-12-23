// SPDX-FileCopyrightText: 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import test from "node:test";
import assert from "node:assert/strict";
import { AbortRun } from "../room-retention/errors.ts";
import {
  describeTarget,
  resolveStorageAccount,
  resolveTarget,
  TARGETS,
} from "./targets.ts";

const DEV_HOST = "psql-weavejs-develop.postgres.database.azure.com";
const PRO_HOST = "psql-weavejs-pro.postgres.database.azure.com";
const connectionString = (account: string) =>
  `DefaultEndpointsProtocol=https;AccountName=${account};AccountKey=SECRETKEY;EndpointSuffix=core.windows.net`;

const env = (host: string, account: string) => ({
  DATABASE_HOST: host,
  DATABASE_NAME: "weavejs",
  DATABASE_PORT: "5432",
  AZURE_STORAGE_ACCOUNT_NAME: account,
  AZURE_STORAGE_CONNECTION_STRING: connectionString(account),
});

test("valid targets are accepted", () => {
  assert.equal(
    resolveTarget("local", env("localhost", "weavejsdevelop")).env,
    "local",
  );
  assert.equal(
    resolveTarget("dev", env(DEV_HOST, "weavejsdevelop")).env,
    "dev",
  );
  assert.equal(resolveTarget("pro", env(PRO_HOST, "weavejspro")).env, "pro");
});

test("local with a remote database aborts", () => {
  assert.throws(
    () => resolveTarget("local", env(DEV_HOST, "weavejsdevelop")),
    /needs a local database host/,
  );
});

test("dev and pro with a local database abort", () => {
  assert.throws(
    () => resolveTarget("dev", env("localhost", "weavejsdevelop")),
    AbortRun,
  );
  assert.throws(
    () => resolveTarget("pro", env("127.0.0.1", "weavejspro")),
    AbortRun,
  );
});

test("pro with the dev storage account aborts", () => {
  assert.throws(
    () => resolveTarget("pro", env(PRO_HOST, "weavejsdevelop")),
    /needs storage account "weavejspro"/,
  );
});

test("local and dev with the pro storage account abort", () => {
  assert.throws(
    () => resolveTarget("local", env("localhost", "weavejspro")),
    AbortRun,
  );
  assert.throws(
    () => resolveTarget("dev", env(DEV_HOST, "weavejspro")),
    AbortRun,
  );
});

test("unregistered database host aborts", () => {
  assert.throws(
    () =>
      resolveTarget(
        "dev",
        env("psql-other.postgres.database.azure.com", "weavejsdevelop"),
      ),
    /does not accept database host/,
  );
  assert.throws(
    () => resolveTarget("pro", env(DEV_HOST, "weavejspro")),
    AbortRun,
  );
});

test("disagreeing storage settings abort", () => {
  assert.throws(
    () =>
      resolveStorageAccount({
        AZURE_STORAGE_ACCOUNT_NAME: "weavejspro",
        AZURE_STORAGE_CONNECTION_STRING: connectionString("weavejsdevelop"),
      }),
    /disagree/,
  );
});

test("the account can come from either setting", () => {
  assert.equal(
    resolveStorageAccount({ AZURE_STORAGE_ACCOUNT_NAME: "WeaveJsPro" }),
    "weavejspro",
  );
  assert.equal(
    resolveStorageAccount({
      AZURE_STORAGE_CONNECTION_STRING: connectionString("weavejspro"),
    }),
    "weavejspro",
  );
  assert.throws(() => resolveStorageAccount({}), AbortRun);
});

test("the registry keeps dev and pro apart", () => {
  assert.notEqual(TARGETS.dev.storageAccount, TARGETS.pro.storageAccount);
});

test("the banner shows the target and no secret", () => {
  const target = resolveTarget("pro", {
    ...env(PRO_HOST, "weavejspro"),
    DATABASE_PASSWORD: "DBSECRET",
  });
  const banner = describeTarget(target).join("\n");
  assert.match(banner, /environment: pro/);
  assert.match(banner, /weavejs@psql-weavejs-pro/);
  assert.match(banner, /weavejspro/);
  assert.doesNotMatch(banner, /SECRETKEY|DBSECRET|AccountKey|DefaultEndpoints/);
});
