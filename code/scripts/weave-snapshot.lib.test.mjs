// SPDX-FileCopyrightText: 2026 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  collectVersions,
  isValidVersion,
  rewriteScopedDependencies,
} from "./weave-snapshot.lib.mjs";

describe("isValidVersion", () => {
  it("accepts release, prerelease and build versions", () => {
    assert.equal(isValidVersion("5.13.0"), true);
    assert.equal(isValidVersion("5.13.0-SNAPSHOT.1765000000"), true);
    assert.equal(isValidVersion("5.13.0-snapshot.1+build.5"), true);
  });

  it("rejects malformed versions", () => {
    assert.equal(isValidVersion(""), false);
    assert.equal(isValidVersion(undefined), false);
    assert.equal(isValidVersion("5.13"), false);
    assert.equal(isValidVersion("5.13.0.1765000000"), false);
    assert.equal(isValidVersion("^5.13.0"), false);
  });
});

describe("rewriteScopedDependencies", () => {
  it("rewrites only @inditextech/* in dependency fields", () => {
    const pkg = {
      name: "@inditextech/weavejs-backend",
      dependencies: {
        "@inditextech/weave-sdk": "5.9.0",
        express: "5.0.0",
      },
      devDependencies: { "@inditextech/weave-types": "5.9.0" },
      peerDependencies: { "@inditextech/weave-sdk": "^5.0.0" },
    };

    const { pkg: next, names } = rewriteScopedDependencies(pkg, "5.13.0-x.1");

    assert.deepEqual(names, [
      "@inditextech/weave-sdk",
      "@inditextech/weave-types",
    ]);
    assert.equal(next.dependencies["@inditextech/weave-sdk"], "5.13.0-x.1");
    assert.equal(next.dependencies.express, "5.0.0");
    assert.equal(
      next.devDependencies["@inditextech/weave-types"],
      "5.13.0-x.1",
    );
    assert.equal(next.peerDependencies["@inditextech/weave-sdk"], "^5.0.0");
    assert.equal(pkg.dependencies["@inditextech/weave-sdk"], "5.9.0");
  });

  it("throws when nothing matches", () => {
    assert.throws(
      () =>
        rewriteScopedDependencies({ dependencies: { express: "5" } }, "1.0.0"),
      /No @inditextech\/\* dependencies/,
    );
  });
});

describe("collectVersions", () => {
  it("returns a single version when the tree is consistent", () => {
    const tree = {
      dependencies: {
        "@inditextech/weave-sdk": { version: "5.13.0" },
        other: {
          dependencies: { "@inditextech/weave-sdk": { version: "5.13.0" } },
        },
      },
    };
    assert.deepEqual(collectVersions(tree, "@inditextech/weave-sdk"), [
      "5.13.0",
    ]);
  });

  it("reports every distinct version in nested dependencies", () => {
    const tree = {
      dependencies: {
        "@inditextech/weave-sdk": { version: "5.13.0" },
        other: {
          dependencies: { "@inditextech/weave-sdk": { version: "5.9.0" } },
        },
      },
    };
    assert.deepEqual(collectVersions(tree, "@inditextech/weave-sdk"), [
      "5.13.0",
      "5.9.0",
    ]);
  });

  it("returns an empty list when the package is absent", () => {
    assert.deepEqual(collectVersions({}, "@inditextech/weave-sdk"), []);
  });
});
