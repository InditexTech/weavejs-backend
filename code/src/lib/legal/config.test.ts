// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import test from "node:test";
import assert from "node:assert/strict";
import {
  assertLegalStartup,
  getLegalConfig,
  latestVersion,
  parseLegalConfig,
} from "./config.ts";

const valid = JSON.stringify({
  "legal-notice": [
    { version: "1.0", material: true },
    { version: "1.1", material: false },
  ],
  "privacy-policy": [{ version: "2026-01", material: true }],
});

test("parses a valid configuration and keeps the order", () => {
  const config = parseLegalConfig({ LEGAL_DOCUMENTS: valid });
  assert.equal(config.required, true);
  assert.deepEqual(
    config.documents["legal-notice"].map((v) => v.version),
    ["1.0", "1.1"],
  );
  assert.equal(latestVersion(config, "legal-notice"), "1.1");
  assert.equal(latestVersion(config, "privacy-policy"), "2026-01");
});

test("enforcement is on when the variable is unset", () => {
  assert.equal(parseLegalConfig({ LEGAL_DOCUMENTS: valid }).required, true);
});

test("enforcement is off only for explicit false values", () => {
  for (const value of ["false", "FALSE", "0", "no", "off", " false "]) {
    assert.equal(
      parseLegalConfig({ LEGAL_ACCEPTANCE_REQUIRED: value }).required,
      false,
      value,
    );
  }
  for (const value of ["true", "1", "yes", "", "banana"]) {
    assert.equal(
      parseLegalConfig({
        LEGAL_ACCEPTANCE_REQUIRED: value,
        LEGAL_DOCUMENTS: valid,
      }).required,
      true,
      value,
    );
  }
});

test("does not need the documents when enforcement is off", () => {
  const config = parseLegalConfig({ LEGAL_ACCEPTANCE_REQUIRED: "false" });
  assert.equal(config.required, false);
});

test("fails when enforcement is on and the documents are unset or empty", () => {
  assert.throws(() => parseLegalConfig({}), /LEGAL_DOCUMENTS/);
  assert.throws(
    () => parseLegalConfig({ LEGAL_DOCUMENTS: "  " }),
    /LEGAL_DOCUMENTS/,
  );
});

test("fails on malformed JSON and on a non-object value", () => {
  assert.throws(
    () => parseLegalConfig({ LEGAL_DOCUMENTS: "{nope" }),
    /not valid JSON/,
  );
  assert.throws(
    () => parseLegalConfig({ LEGAL_DOCUMENTS: "[]" }),
    /keyed by document slug/,
  );
  assert.throws(
    () => parseLegalConfig({ LEGAL_DOCUMENTS: "null" }),
    /keyed by document slug/,
  );
});

test("fails on an unknown slug", () => {
  const raw = JSON.stringify({
    ...JSON.parse(valid),
    cookies: [{ version: "1", material: true }],
  });
  assert.throws(
    () => parseLegalConfig({ LEGAL_DOCUMENTS: raw }),
    /unknown slug "cookies"/,
  );
});

test("fails when a slug is missing or has no versions", () => {
  const missing = JSON.stringify({
    "legal-notice": [{ version: "1", material: true }],
  });
  assert.throws(
    () => parseLegalConfig({ LEGAL_DOCUMENTS: missing }),
    /privacy-policy/,
  );
  const empty = JSON.stringify({ ...JSON.parse(valid), "legal-notice": [] });
  assert.throws(
    () => parseLegalConfig({ LEGAL_DOCUMENTS: empty }),
    /legal-notice/,
  );
});

test("fails on duplicate versions within a slug", () => {
  const raw = JSON.stringify({
    ...JSON.parse(valid),
    "legal-notice": [
      { version: "1.0", material: true },
      { version: "1.0", material: false },
    ],
  });
  assert.throws(
    () => parseLegalConfig({ LEGAL_DOCUMENTS: raw }),
    /duplicate version "1.0"/,
  );
});

test("fails on a bad version or a missing material flag", () => {
  const badVersion = JSON.stringify({
    ...JSON.parse(valid),
    "legal-notice": [{ version: "", material: true }],
  });
  assert.throws(
    () => parseLegalConfig({ LEGAL_DOCUMENTS: badVersion }),
    /non-empty string/,
  );
  const noMaterial = JSON.stringify({
    ...JSON.parse(valid),
    "legal-notice": [{ version: "1" }],
  });
  assert.throws(
    () => parseLegalConfig({ LEGAL_DOCUMENTS: noMaterial }),
    /material/,
  );
});

test("startup fails when enforcement is on and the database layer is off", () => {
  const on = parseLegalConfig({ LEGAL_DOCUMENTS: valid });
  assert.throws(() => assertLegalStartup(on, false), /features\.threads/);
  assert.doesNotThrow(() => assertLegalStartup(on, true));
});

test("startup passes with enforcement off whatever the database layer", () => {
  const off = parseLegalConfig({ LEGAL_ACCEPTANCE_REQUIRED: "false" });
  assert.doesNotThrow(() => assertLegalStartup(off, false));
  assert.doesNotThrow(() => assertLegalStartup(off, true));
});

test("getLegalConfig fails on an invalid environment and does not cache the failure", () => {
  const prevDocs = process.env.LEGAL_DOCUMENTS;
  const prevReq = process.env.LEGAL_ACCEPTANCE_REQUIRED;
  try {
    delete process.env.LEGAL_DOCUMENTS;
    delete process.env.LEGAL_ACCEPTANCE_REQUIRED;
    assert.throws(() => getLegalConfig(), /LEGAL_DOCUMENTS/);
    process.env.LEGAL_DOCUMENTS = valid;
    assert.equal(getLegalConfig().required, true);
  } finally {
    if (prevDocs === undefined) delete process.env.LEGAL_DOCUMENTS;
    else process.env.LEGAL_DOCUMENTS = prevDocs;
    if (prevReq === undefined) delete process.env.LEGAL_ACCEPTANCE_REQUIRED;
    else process.env.LEGAL_ACCEPTANCE_REQUIRED = prevReq;
  }
});
