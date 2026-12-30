import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = p => readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const pkg = JSON.parse(read("package.json"));
const lock = JSON.parse(read("package-lock.json"));

test("v0.8.7 lockfile versions match resolved tarballs (sed-corruption guard)", () => {
  // Build #67 npm ci failed: bumping app 0.8.1 -> 0.8.2 with a blind sed
  // rewrote @xmldom/xmldom 0.8.15 to nonexistent 0.8.25 in package-lock.
  // Clean CI then 404s fetching xmldom-0.8.25.tgz; a warm local npm cache
  // hid it. Every registry entry's version must match its tarball URL.
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (!entry.resolved?.includes("registry.npmjs.org") || !entry.version) continue;
    assert.ok(
      entry.resolved.endsWith(`-${entry.version}.tgz`),
      `${path}: version ${entry.version} != resolved ${entry.resolved}`,
    );
  }
  assert.equal(lock.packages["node_modules/@xmldom/xmldom"].version, "0.8.15");
  assert.equal(lock.packages["node_modules/pe-library"].version, "0.4.1");
});
test("version 0.8.7 distinguishable, lock root in sync", () => {
  assert.equal(pkg.version, "0.8.10");
  assert.equal(lock.version, "0.8.10");
  assert.equal(lock.packages[""].version, "0.8.10");
});
