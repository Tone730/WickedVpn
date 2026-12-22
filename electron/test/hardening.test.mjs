import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
import { FREE_TUNNEL_SOURCES, HARDENING_CHECKS, canSellFreeSource,
  hardeningScore, recommendFreeSources } from "../../src/lib/hardening.ts";
import { HIDE_METHODS } from "../../src/lib/layers.ts";

test("free sources: third-party never sellable, own-server only", () => {
  for (const id of ["psiphon", "lantern", "snowflake", "webtunnel", "netbird-cloud",
    "twingate-free", "openvpn-cloud", "adguard-free", "hotspot-basic"])
    assert.equal(canSellFreeSource(id), false, id);
  for (const id of ["softether-own", "firezone", "chisel-own", "wstunnel-own", "iodine-own"])
    assert.equal(canSellFreeSource(id), true, id);
  assert.ok(FREE_TUNNEL_SOURCES.every(s => s.catchNote.length > 30 && s.url.startsWith("https://")));
  assert.ok(FREE_TUNNEL_SOURCES.every(s => !s.tunnelsInWicked)); // honest: none tunnel in-app yet
});
test("recommendations: goals filter honestly", () => {
  assert.ok(recommendFreeSources("sell").every(s => s.sellable));
  assert.ok(recommendFreeSources("no-account").every(s => !s.accountRequired && !s.cardRequired));
  assert.ok(recommendFreeSources("censored-network").some(s => s.id === "psiphon"));
  assert.ok(recommendFreeSources("backup").every(s => s.officialClientOnly));
});
test("hardening score: points only for proven checks", () => {
  const none = hardeningScore([]);
  assert.equal(none.score, 0); assert.equal(none.max, 100);
  assert.equal(none.missing.length, HARDENING_CHECKS.length);
  const all = hardeningScore(HARDENING_CHECKS.map(c => c.id));
  assert.equal(all.score, 100); assert.equal(all.missing.length, 0);
  assert.equal(hardeningScore(["bogus"]).score, 0);
});
test("tor bundled: pinned in CI, service client-only, warp detection fixed-path", () => {
  const ci = readFileSync(new URL("../../ci/windows-build.yml", import.meta.url), "utf8");
  assert.match(ci, /tor-expert-bundle-windows-x86_64-\$version/);
  assert.match(ci, /"16\.0\.4"/);
  assert.match(ci, /a604c095282582fb7a466a47c945715f0ea148cbe8bbfe71a070970c702dbbd9/);
  assert.match(ci, /SHA-256 mismatch/);
  const svc = readFileSync(new URL("../../service/Wicked.Core/Engine/ExternalLayers.cs", import.meta.url), "utf8");
  assert.match(svc, /ClientOnly 1/); assert.match(svc, /SocksPort 127\.0\.0\.1:9050/);
  assert.doesNotMatch(svc, /ExitRelay|ORPort/);
  assert.match(svc, /Bootstrapped /); // ready only at 100%
  assert.match(svc, /Cloudflare WARP", "warp-cli\.exe/); // fixed Program Files path
  assert.doesNotMatch(svc, /Environment\.GetEnvironmentVariable\("PATH"\)/);
  const tor = HIDE_METHODS.find(m => m.id === "tor");
  assert.equal(tor.sellable, false);
  assert.match(tor.how, /16\.0\.4/);
});
test("ipc: warp/tor commands wired end to end", () => {
  const pipe = readFileSync(new URL("../../service/Wicked.Core/Ipc/WickedPipeServer.cs", import.meta.url), "utf8");
  for (const c of ["warp-status", "tor-start", "tor-stop", "tor-status"]) assert.match(pipe, new RegExp(`case "${c}"`));
  const main = readFileSync(new URL("../main.cjs", import.meta.url), "utf8");
  const preload = readFileSync(new URL("../preload.cjs", import.meta.url), "utf8");
  for (const c of ["warp-status", "tor-start", "tor-stop", "tor-status"]) assert.match(main, new RegExp(c));
  for (const f of ["warpStatus", "torStart", "torStop", "torStatus"]) assert.match(preload, new RegExp(f));
});
