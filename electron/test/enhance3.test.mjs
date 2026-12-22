import test from "node:test"; import assert from "node:assert";
import { project, simulatedLoad, validateBackendUrl, backendHealthUrl, PLANS, PAYMENT_NOTE,
  DEFAULT_AMNEZIA, validateAmnezia, amneziaSnippet, recommendMtu, rankDnsResults,
  sanitizeLeakHistory, pushLeakHistory, crc32, buildZip, peerPackFiles, STRINGS3, t3 } from "../../src/lib/enhance3.ts";
import { STRINGS } from "../../src/lib/enhance2.ts";

test("map projection clamps", () => {
  assert.deepEqual(project(85, -180), { x: 0, y: 0 });
  assert.deepEqual(project(-85, 180), { x: 100, y: 100 });
  assert.equal(project(999, 999).x, 100);
});
test("simulated load deterministic + bounded + labeled honest", () => {
  assert.equal(simulatedLoad("us-nyc-dc", 0), simulatedLoad("us-nyc-dc", 599999));
  for (let i = 0; i < 50; i++) { const v = simulatedLoad("x" + i, i * 600000); assert.ok(v >= 5 && v <= 85); }
});
test("backend url https-only, health url", () => {
  assert.equal(validateBackendUrl("https://a.example.com"), null);
  assert.ok(validateBackendUrl("http://a.example.com"));
  assert.equal(validateBackendUrl("http://localhost:8080"), null);
  assert.ok(validateBackendUrl("https://user:pass@a.example.com"));
  assert.equal(backendHealthUrl("https://a.example.com/"), "https://a.example.com/health");
});
test("payment placeholder honest", () => {
  assert.ok(PLANS.length >= 2 && PAYMENT_NOTE.includes("not open yet"));
});
test("amnezia validation + snippet", () => {
  assert.equal(validateAmnezia(DEFAULT_AMNEZIA), null);
  assert.ok(validateAmnezia({ ...DEFAULT_AMNEZIA, jmin: 90, jmax: 10 }));
  assert.ok(validateAmnezia({ ...DEFAULT_AMNEZIA, h2: 1 }));
  assert.ok(amneziaSnippet(DEFAULT_AMNEZIA).includes("stock WireGuard does not understand"));
});
test("mtu optimizer", () => {
  assert.equal(recommendMtu("ethernet", false).mtu, 1420);
  assert.ok(recommendMtu("mobile", true).mtu >= 1280);
  assert.ok(recommendMtu("pppoe", false).mtu < recommendMtu("ethernet", false).mtu + 1);
});
test("dns ranking failures last", () => {
  assert.deepEqual(rankDnsResults([{ ms: null }, { ms: 30 }, { ms: 10 }]).map(r => r.ms), [10, 30, null]);
});
test("leak history sanitize + cap", () => {
  assert.deepEqual(sanitizeLeakHistory("junk"), []);
  let h = []; for (let i = 0; i < 60; i++) h = pushLeakHistory(h, { at: "2026-12-22", summary: "dns: indicative" });
  assert.equal(h.length, 50);
});
test("zip store format + peer pack warning", () => {
  const zip = buildZip(peerPackFiles("SERVER", [{ name: "Phone", conf: "CLIENT" }]));
  assert.equal(new DataView(zip.buffer).getUint32(0, true), 0x04034b50); // local header
  const text = new TextDecoder().decode(zip);
  assert.ok(text.includes("wicked-peer-pack") === false); // filename is download name, not inside
  assert.ok(text.includes("PRIVATE KEYS") && text.includes("wicked-home-phone.conf") && text.includes("CLIENT"));
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});
test("spanish parity full", () => {
  assert.deepEqual(Object.keys(STRINGS.es).sort(), Object.keys(STRINGS.en).sort());
  assert.deepEqual(Object.keys(STRINGS3.es).sort(), Object.keys(STRINGS3.en).sort());
  assert.equal(t3("es", "map"), "Mapa de ubicaciones");
});
