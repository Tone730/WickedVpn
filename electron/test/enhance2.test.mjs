import test from "node:test"; import assert from "node:assert";
import { t, sanitizeLang, matchShortcut, sanitizeOnboarding, makeManagedPeers, revokePeer,
  rotatePeer, setPeerCap, validateCapMbps, buildManagedConfigs, evaluateHealth, healthScore } from "../../src/lib/enhance2.ts";
const K = c => c.repeat(43) + "=";
const input = { endpointHost: "home.duckdns.org", port: 51820, dns: "9.9.9.9" };
const server = { privateKey: K("A"), publicKey: K("B") };
const peers = () => makeManagedPeers([
  { name: "Phone", keys: { privateKey: K("C"), publicKey: K("D") } },
  { name: "Laptop", keys: { privateKey: K("E"), publicKey: K("F") } }]);

test("i18n en/es + sanitize", () => {
  assert.equal(t("es", "connect"), "CONECTAR");
  assert.equal(t("en", "connect"), "CONNECT");
  assert.equal(sanitizeLang("es"), "es"); assert.equal(sanitizeLang("fr"), "en"); assert.equal(sanitizeLang(null), "en");
});
test("shortcuts", () => {
  assert.equal(matchShortcut({ key: "3", ctrlKey: true }), "page-2");
  assert.equal(matchShortcut({ key: "k", ctrlKey: true, targetTag: "INPUT" }), "search");
  assert.equal(matchShortcut({ key: "Enter", ctrlKey: true }), "toggle-connect");
  assert.equal(matchShortcut({ key: "?" }), "help");
  assert.equal(matchShortcut({ key: "?", targetTag: "INPUT" }), null);
  assert.equal(matchShortcut({ key: "Escape" }), "close");
  assert.equal(matchShortcut({ key: "x" }), null);
});
test("onboarding sanitize clamps", () => {
  assert.deepEqual(sanitizeOnboarding(null), { done: false, step: 0 });
  assert.deepEqual(sanitizeOnboarding({ done: true, step: 99 }), { done: true, step: 3 });
});
test("revoke excludes peer from server conf; rotate swaps keys", () => {
  let p = revokePeer(peers(), "Phone");
  const { serverConf, clientConfs } = buildManagedConfigs(input, server, p);
  assert.ok(!serverConf.includes(K("D")) && serverConf.includes(K("F")));
  assert.equal(clientConfs.length, 1);
  p = rotatePeer(p, "Phone", { privateKey: K("G"), publicKey: K("H") });
  assert.equal(p[0].revoked, false); assert.equal(p[0].ip, "10.66.66.2");
  assert.ok(buildManagedConfigs(input, server, p).serverConf.includes(K("H")));
  assert.throws(() => buildManagedConfigs(input, server, revokePeer(revokePeer(peers(), "Phone"), "Laptop")));
});
test("bandwidth caps validated + recorded honestly", () => {
  assert.equal(validateCapMbps(0), null); assert.ok(validateCapMbps(-1)); assert.ok(validateCapMbps(1.5));
  const p = setPeerCap(peers(), "Phone", 50);
  const { serverConf } = buildManagedConfigs(input, server, p);
  assert.ok(serverConf.includes("cap 50 Mbps, not enforced by WireGuard"));
  assert.throws(() => setPeerCap(peers(), "Phone", 99999));
});
test("health evaluation", () => {
  const good = evaluateHealth({ serviceUp: true, publicIpKnown: true, cgnatSuspected: false, portValid: true, activePeers: 2, configsGenerated: true });
  assert.equal(healthScore(good), 100);
  const bad = evaluateHealth({ serviceUp: false, publicIpKnown: true, cgnatSuspected: true, portValid: false, activePeers: 0, configsGenerated: false });
  assert.equal(healthScore(bad), 0);
  assert.ok(bad[1].detail.includes("CGNAT"));
});
