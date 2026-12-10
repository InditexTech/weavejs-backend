// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import test from "node:test";
import assert from "node:assert/strict";
import { checkNoticeAcceptance } from "./noticeAcceptance.ts";

const on = { required: true, acceptedVersions: ["v1", "v2"] };
const off = { required: false, acceptedVersions: ["v1"] };

test("enforcement on: missing, false or non-boolean flag is rejected", () => {
  for (const body of [
    {},
    undefined,
    { noticeVersion: "v1" },
    { acceptedPersonalDataNotice: false, noticeVersion: "v1" },
    { acceptedPersonalDataNotice: "true", noticeVersion: "v1" },
  ]) {
    const result = checkNoticeAcceptance(body, on);
    assert.equal(result.ok, false);
    assert.equal(
      !result.ok && result.code,
      "NOTICE_NOT_ACCEPTED",
      JSON.stringify(body),
    );
  }
});

test("enforcement on: missing version is rejected", () => {
  const result = checkNoticeAcceptance(
    { acceptedPersonalDataNotice: true },
    on,
  );
  assert.equal(result.ok, false);
  assert.equal(!result.ok && result.code, "NOTICE_NOT_ACCEPTED");
});

test("enforcement on: unknown or non-string version has a distinct error", () => {
  for (const noticeVersion of ["v9", "", 1, {}]) {
    const result = checkNoticeAcceptance(
      { acceptedPersonalDataNotice: true, noticeVersion },
      on,
    );
    assert.equal(result.ok, false);
    assert.equal(
      !result.ok && result.code,
      "NOTICE_VERSION_NOT_ACCEPTED",
      String(noticeVersion),
    );
  }
});

test("enforcement on: accepted version is returned for recording", () => {
  assert.deepEqual(
    checkNoticeAcceptance(
      { acceptedPersonalDataNotice: true, noticeVersion: "v2" },
      on,
    ),
    { ok: true, noticeVersion: "v2" },
  );
});

test("enforcement off: absent fields pass and record nothing", () => {
  assert.deepEqual(checkNoticeAcceptance({}, off), {
    ok: true,
    noticeVersion: null,
  });
  assert.deepEqual(checkNoticeAcceptance(undefined, off), {
    ok: true,
    noticeVersion: null,
  });
});

test("enforcement off: valid fields are recorded", () => {
  assert.deepEqual(
    checkNoticeAcceptance(
      { acceptedPersonalDataNotice: true, noticeVersion: "v1" },
      off,
    ),
    { ok: true, noticeVersion: "v1" },
  );
});

test("enforcement off: false flag with a valid version records nothing", () => {
  assert.deepEqual(
    checkNoticeAcceptance(
      { acceptedPersonalDataNotice: false, noticeVersion: "v1" },
      off,
    ),
    { ok: true, noticeVersion: null },
  );
});

test("enforcement off: an unknown version is still rejected", () => {
  const result = checkNoticeAcceptance(
    { acceptedPersonalDataNotice: true, noticeVersion: "nope" },
    off,
  );
  assert.equal(result.ok, false);
  assert.equal(!result.ok && result.code, "NOTICE_VERSION_NOT_ACCEPTED");
});
