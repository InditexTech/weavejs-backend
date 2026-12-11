// SPDX-FileCopyrightText: 2026 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

const SCOPE_PREFIX = "@inditextech/";
const DEPENDENCY_FIELDS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
];

const SEMVER_REGEX =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

export function isValidVersion(version) {
  return typeof version === "string" && SEMVER_REGEX.test(version);
}

export function rewriteScopedDependencies(pkg, version) {
  const names = new Set();
  const next = { ...pkg };

  for (const field of DEPENDENCY_FIELDS) {
    if (!pkg[field]) continue;
    next[field] = { ...pkg[field] };
    for (const name of Object.keys(next[field])) {
      if (name.startsWith(SCOPE_PREFIX)) {
        next[field][name] = version;
        names.add(name);
      }
    }
  }

  if (names.size === 0) {
    throw new Error(`No ${SCOPE_PREFIX}* dependencies found to rewrite`);
  }

  return { pkg: next, names: [...names].sort((a, b) => a.localeCompare(b)) };
}

export function collectVersions(lsTree, name) {
  const versions = new Set();

  const visit = (deps) => {
    if (!deps) return;
    for (const [depName, dep] of Object.entries(deps)) {
      if (depName === name && dep.version) versions.add(dep.version);
      visit(dep.dependencies);
    }
  };

  visit(lsTree?.dependencies);

  return [...versions].sort((a, b) => a.localeCompare(b));
}
