// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import test from "node:test";
import assert from "node:assert/strict";
import { getNoticeConfig, parseNoticeConfig } from "./notice.ts";

test("enforcement is on when the variable is unset", () => {
  const config = parseNoticeConfig({ NOTICE_VERSIONS_ACCEPTED: "2026-01" });
  assert.equal(config.required, true);
  assert.deepEqual(config.acceptedVersions, ["2026-01"]);
});

test("enforcement is off only for explicit false values", () => {
  for (const value of ["false", "FALSE", "0", "no", "off", " false "]) {
    const config = parseNoticeConfig({ NOTICE_ACCEPTANCE_REQUIRED: value });
    assert.equal(config.required, false, value);
  }
  for (const value of ["true", "1", "yes", "", "banana"]) {
    const config = parseNoticeConfig({
      NOTICE_ACCEPTANCE_REQUIRED: value,
      NOTICE_VERSIONS_ACCEPTED: "v1",
    });
    assert.equal(config.required, true, value);
  }
});

test("parses a multi-version list, trimming and dropping empties", () => {
  const config = parseNoticeConfig({
    NOTICE_VERSIONS_ACCEPTED: " v1, v2 ,,v3 ",
  });
  assert.deepEqual(config.acceptedVersions, ["v1", "v2", "v3"]);
});

test("fails when enforcement is on and the list is unset or empty", () => {
  assert.throws(() => parseNoticeConfig({}), /NOTICE_VERSIONS_ACCEPTED/);
  assert.throws(
    () => parseNoticeConfig({ NOTICE_VERSIONS_ACCEPTED: " , " }),
    /NOTICE_VERSIONS_ACCEPTED/,
  );
});

test("allows an empty list when enforcement is off", () => {
  const config = parseNoticeConfig({ NOTICE_ACCEPTANCE_REQUIRED: "false" });
  assert.equal(config.required, false);
  assert.deepEqual(config.acceptedVersions, []);
});

test("getNoticeConfig fails on an invalid environment and does not cache the failure", () => {
  const saved = { ...process.env };
  try {
    delete process.env.NOTICE_ACCEPTANCE_REQUIRED;
    delete process.env.NOTICE_VERSIONS_ACCEPTED;
    assert.throws(() => getNoticeConfig(), /NOTICE_VERSIONS_ACCEPTED/);

    process.env.NOTICE_VERSIONS_ACCEPTED = "v1";
    assert.deepEqual(getNoticeConfig(), {
      required: true,
      acceptedVersions: ["v1"],
    });
  } finally {
    process.env = saved;
  }
});
