import test from "node:test"; import assert from "node:assert";
import {
  classifyDnsLeak, classifyIpv6, classifyWebRtc, parseIceCandidate,
  computeDownloadMbps, validateSpeedEndpoint, summarizeLatency,
  toggleFavorite, pushRecent, sanitizeIdList,
  DEFAULT_AUTOMATION_RULES, mergeAutomationRules, shouldAutoConnect, isUntrustedWifi,
  redactText, redactValue, buildDiagnostics,
  parseSignedEnvelope, verifySignedDirectory, PINNED_DIRECTORY_PUBLIC_KEY_B64,
} from "../../src/lib/vpn-extras.ts";

test("leak classification is indicative-only, never a fake pass", () => {
  const statuses = [
    classifyDnsLeak([], []).status, classifyDnsLeak(["8.8.8.8"], []).status,
    classifyDnsLeak(["8.8.8.8"], ["10.8.0.1"]).status, classifyDnsLeak(["10.8.0.1"], ["10.8.0.1"]).status,
    classifyIpv6(null, false).status, classifyIpv6("2001:db8::1", false).status,
    classifyIpv6("203.0.113.9", false).status,
    classifyWebRtc([], []).status,
  ];
  assert.ok(!statuses.includes("pass"));
  assert.equal(classifyDnsLeak([], ["10.8.0.1"]).status, "inconclusive"); // browser can't see resolver
  assert.equal(classifyDnsLeak(["8.8.8.8"], []).status, "inconclusive");  // no expected resolver named
  assert.equal(classifyDnsLeak(["8.8.8.8"], ["10.8.0.1"]).status, "indicative-leak");
  assert.equal(classifyDnsLeak(["10.8.0.1"], ["10.8.0.1"]).status, "indicative-ok");
  assert.equal(classifyIpv6("2001:db8::1", false).status, "indicative-leak");
  assert.equal(classifyIpv6("203.0.113.9", false).status, "inconclusive"); // v4 answer proves nothing
  const srflx = parseIceCandidate("candidate:1 1 udp 2122260223 203.0.113.9 54321 typ srflx raddr 192.168.1.5 rport 54321");
  assert.equal(srflx.type, "srflx"); assert.equal(srflx.address, "203.0.113.9");
  assert.equal(classifyWebRtc([srflx], []).status, "inconclusive");
  assert.equal(classifyWebRtc([srflx], ["198.51.100.7"]).status, "indicative-leak");
  assert.equal(classifyWebRtc([srflx], ["203.0.113.9"]).status, "indicative-ok");
  const host = parseIceCandidate("candidate:2 1 udp 2122260223 abc123.local 54321 typ host");
  assert.equal(classifyWebRtc([host], ["198.51.100.7"]).status, "inconclusive"); // no public addr seen
  assert.equal(parseIceCandidate("garbage"), null);
});

test("speed: real bytes only, endpoint must be user-specified https", () => {
  assert.equal(computeDownloadMbps(12_500_000, 1000), 100);
  assert.equal(computeDownloadMbps(0, 1000), null);
  assert.equal(computeDownloadMbps(1000, 0), null);
  assert.equal(validateSpeedEndpoint("").ok, false);
  assert.match(validateSpeedEndpoint("").error, /not run/);
  assert.equal(validateSpeedEndpoint("http://example.com/file").ok, false);
  assert.equal(validateSpeedEndpoint("http://localhost:8080/file").ok, true);
  assert.equal(validateSpeedEndpoint("https://user:pass@example.com/file").ok, false);
  assert.equal(validateSpeedEndpoint("https://example.com/file.bin").ok, true);
  assert.deepEqual(summarizeLatency([30, 10, 20]), { count: 3, min: 10, median: 20, max: 30 });
  assert.equal(summarizeLatency([]), null);
});

test("favorites/recents persist-shape: dedupe, cap, sanitize", () => {
  assert.deepEqual(toggleFavorite([], "us-nyc-dc"), ["us-nyc-dc"]);
  assert.deepEqual(toggleFavorite(["us-nyc-dc"], "us-nyc-dc"), []);
  assert.deepEqual(toggleFavorite(["a"], "bad id!"), ["a"]);
  assert.deepEqual(pushRecent(["a", "b"], "b"), ["b", "a"]);
  assert.equal(pushRecent(Array.from({ length: 20 }, (_, i) => "id" + i), "new").length, 8);
  assert.deepEqual(sanitizeIdList(["a", "a", 5, "bad id", "b"]), ["a", "b"]);
  assert.deepEqual(sanitizeIdList("nope"), []);
});

test("automation defaults OFF; auto-connect only on explicit opt-in", () => {
  for (const [k, v] of Object.entries(DEFAULT_AUTOMATION_RULES))
    if (typeof v === "boolean") assert.equal(v, false, k);
  assert.deepEqual(mergeAutomationRules(null), DEFAULT_AUTOMATION_RULES);
  assert.deepEqual(mergeAutomationRules({ trayEnabled: "yes", trustedSsids: [" Home ", "Home", 3] }),
    { ...DEFAULT_AUTOMATION_RULES, trustedSsids: ["Home"] });
  assert.equal(shouldAutoConnect(DEFAULT_AUTOMATION_RULES, { kind: "launch" }).connect, false);
  assert.equal(shouldAutoConnect({ ...DEFAULT_AUTOMATION_RULES, autoConnectOnLaunch: true }, { kind: "launch" }).connect, true);
  const wifi = { ...DEFAULT_AUTOMATION_RULES, autoConnectOnUntrustedWifi: true, trustedSsids: ["Home"] };
  assert.equal(shouldAutoConnect(wifi, { kind: "wifi", ssid: null }).connect, false); // never guess
  assert.equal(shouldAutoConnect(wifi, { kind: "wifi", ssid: "home" }).connect, false);
  assert.equal(shouldAutoConnect(wifi, { kind: "wifi", ssid: "CoffeeShop" }).connect, true);
  assert.equal(isUntrustedWifi(wifi, ""), false);
});

test("diagnostics export: no keys, IPs, account numbers or emails", () => {
  const key = "A".repeat(43) + "=";
  assert.ok(!redactText(`key ${key} ip 203.0.113.9 v6 2001:db8::1 acct 1234 5678 9012 3456 a@b.com`)
    .match(/203\.0\.113|2001:db8|1234|a@b\.com|AAAA/));
  const red = redactValue({ privateKey: key, accountId: "1234567890123456", phase: "connected",
    nested: { token: "x", note: "from 192.168.1.5" } });
  assert.ok(!("privateKey" in red) && !("accountId" in red) && !("token" in red.nested));
  assert.equal(red.phase, "connected"); assert.match(red.nested.note, /ip-redacted/);
  const diag = buildDiagnostics({
    appVersion: "0.2.0", phase: "disconnected", selectedLocationId: "us-nyc-dc",
    vpnSettings: { killSwitch: false }, automation: DEFAULT_AUTOMATION_RULES,
    favoritesCount: 1, recentsCount: 2, directoryCount: 12,
    leakResults: [{ check: "webrtc", status: "indicative-leak", detail: "x", observed: ["203.0.113.9"] }],
    userAgent: "test",
  }, new Date("2026-12-22T00:00:00Z"));
  const text = JSON.stringify(diag);
  assert.ok(!text.includes("203.0.113.9"));           // observed IPs reduced to counts
  assert.equal(diag.leakChecks[0].observedCount, 1);
  assert.equal(diag.generatedAt, "2026-12-22T00:00:00.000Z");
});

test("signed directory: unsigned/tampered/wrong-key rejected, valid Ed25519 accepted", async () => {
  assert.equal(PINNED_DIRECTORY_PUBLIC_KEY_B64, null); // no trust anchor published yet
  const payload = JSON.stringify([{ id: "own-1", country: "US", city: "NYC", code: "US",
    region: "Americas", kind: "own-server", host: "vpn.example.com", port: 51820 }]);
  // Unsigned is rejected before anything else.
  assert.equal(parseSignedEnvelope({ payload }).ok, false);
  assert.match(parseSignedEnvelope({ payload }).error, /unsigned/);
  assert.equal((await verifySignedDirectory({ payload, signature: "AAAA" }, null)).ok, false);

  const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const pubB64 = Buffer.from(await crypto.subtle.exportKey("raw", pair.publicKey)).toString("base64");
  const sig = Buffer.from(await crypto.subtle.sign({ name: "Ed25519" }, pair.privateKey,
    new TextEncoder().encode(payload))).toString("base64");

  const good = await verifySignedDirectory({ payload, signature: sig, keyId: "test" }, pubB64);
  assert.equal(good.ok, true); assert.equal(good.locations[0].id, "own-1");
  assert.equal(good.locations[0].sample, false);

  const tampered = payload.replace("NYC", "MIA");
  const bad = await verifySignedDirectory({ payload: tampered, signature: sig }, pubB64);
  assert.equal(bad.ok, false); assert.match(bad.error, /does not match/);

  const other = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const otherPub = Buffer.from(await crypto.subtle.exportKey("raw", other.publicKey)).toString("base64");
  assert.equal((await verifySignedDirectory({ payload, signature: sig }, otherPub)).ok, false);

  // Valid signature over an invalid directory is still rejected.
  const junk = JSON.stringify([{ id: "x" }]);
  const junkSig = Buffer.from(await crypto.subtle.sign({ name: "Ed25519" }, pair.privateKey,
    new TextEncoder().encode(junk))).toString("base64");
  assert.equal((await verifySignedDirectory({ payload: junk, signature: junkSig }, pubB64)).ok, false);
});
