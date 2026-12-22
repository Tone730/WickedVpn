import test from "node:test"; import assert from "node:assert";
import { buildMultiPeerConfigs, redactLog, statsSummary, sparklinePoints, exportSettings, parseImportedSettings, compareVersions, sanitizeSplitTunnel, validateDdnsHost, ddnsUpdateUrl, DNS_PRESETS } from "../../src/lib/enhance.ts";
const K = c => c.repeat(43) + "=";
test("multi-peer configs: unique IPs, server lists all peers", () => {
  const { serverConf, clientConfs } = buildMultiPeerConfigs(
    { endpointHost: "home.duckdns.org", port: 51820, dns: "9.9.9.9" },
    { privateKey: K("A"), publicKey: K("B") },
    [{ name: "Phone", keys: { privateKey: K("C"), publicKey: K("D") } },
     { name: "Laptop!", keys: { privateKey: K("E"), publicKey: K("F") } }]);
  assert.equal(clientConfs.length, 2);
  assert.ok(clientConfs[0].conf.includes("Address = 10.66.66.2/32"));
  assert.ok(clientConfs[1].conf.includes("Address = 10.66.66.3/32"));
  assert.ok(serverConf.includes(K("D")) && serverConf.includes(K("F")));
  assert.equal(clientConfs[1].name, "Laptop");
  assert.throws(() => buildMultiPeerConfigs({ endpointHost: "x.co", port: 1, dns: "1.1.1.1" }, { privateKey: K("A"), publicKey: K("B") }, []));
});
test("redactLog hides keys, tokens, public IPs but keeps LAN", () => {
  const out = redactLog(`PrivateKey = ${K("A")} token=abc123 from 8.8.8.8 via 192.168.1.5`);
  assert.ok(!out.includes(K("A")) && !out.includes("abc123") && !out.includes("8.8.8.8"));
  assert.ok(out.includes("192.168.1.5"));
});
test("stats summary + sparkline", () => {
  const s = statsSummary([{ at: 1, latencyMs: 10 }, { at: 2, latencyMs: 30 }]);
  assert.deepEqual([s.count, s.min, s.max, s.avg, s.jitter], [2, 10, 30, 20, 20]);
  assert.ok(sparklinePoints([{ at: 1, latencyMs: 10 }]).includes(","));
  assert.equal(statsSummary([]).count, 0);
});
test("settings export/import roundtrip, secrets refused", () => {
  const text = exportSettings({ "wicked.favorites": '["a"]', "wicked.selectedLocation": "Miami, US", "evil": "x" });
  const back = parseImportedSettings(text);
  assert.equal(back["wicked.favorites"], '["a"]'); assert.ok(!("evil" in back));
  assert.equal(parseImportedSettings('{"app":"wicked-vpn","settings":{"wicked.favorites":"' + K("A") + '"}}'), null);
  assert.equal(parseImportedSettings("nope"), null);
});
test("versions, split tunnel, ddns, dns presets", () => {
  assert.equal(compareVersions("v0.2.2", "0.2.1"), 1); assert.equal(compareVersions("0.2.2", "0.2.2"), 0);
  assert.deepEqual(sanitizeSplitTunnel({ mode: "bogus", apps: [" a.exe ", "a.exe", 5] }), { mode: "off", apps: ["a.exe"] });
  assert.equal(validateDdnsHost("me.duckdns.org"), null); assert.ok(validateDdnsHost("https://x"));
  assert.ok(ddnsUpdateUrl("https://x/?domains={host}&token={token}", "me.duckdns.org").includes("YOUR_TOKEN"));
  assert.ok(DNS_PRESETS.length >= 4);
});
