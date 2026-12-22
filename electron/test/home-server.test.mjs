import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
import { validateHomeServer, buildHomeServerConfigs, isWgKey } from "../../src/lib/home-server.ts";
const K = c => c.repeat(43) + "=";
test("home server validation rejects private IP, bad port, bad dns", () => {
  assert.equal(validateHomeServer({ endpointHost: "home.example.com", port: 51820, dns: "1.1.1.1" }), null);
  assert.match(validateHomeServer({ endpointHost: "192.168.1.5", port: 51820, dns: "1.1.1.1" }), /private LAN/);
  assert.ok(validateHomeServer({ endpointHost: "https://x.com", port: 51820, dns: "1.1.1.1" }));
  assert.ok(validateHomeServer({ endpointHost: "x.com", port: 0, dns: "1.1.1.1" }));
  assert.ok(validateHomeServer({ endpointHost: "x.com", port: 51820, dns: "dns" }));
});
test("configs cross-reference keys and endpoint", () => {
  const { serverConf, clientConf } = buildHomeServerConfigs(
    { endpointHost: "home.example.com", port: 51820, dns: "1.1.1.1" },
    { privateKey: K("A"), publicKey: K("B") }, { privateKey: K("C"), publicKey: K("D") });
  assert.ok(serverConf.includes("PrivateKey = " + K("A")) && serverConf.includes("PublicKey = " + K("D")));
  assert.ok(clientConf.includes("PrivateKey = " + K("C")) && clientConf.includes("PublicKey = " + K("B")));
  assert.ok(clientConf.includes("Endpoint = home.example.com:51820"));
  assert.ok(isWgKey(K("A")) && !isWgKey("nope"));
});
test("black-screen regression: vite base is relative for file:// packaging", () => {
  const cfg = readFileSync(new URL("../../vite.config.ts", import.meta.url), "utf8");
  assert.match(cfg, /base:\s*"\.\/"/);
  const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  assert.ok(!html.includes('href="/'), "no absolute asset hrefs");
  const app = readFileSync(new URL("../../src/app/App.tsx", import.meta.url), "utf8");
  assert.ok(!app.includes('src="/'), "no absolute img src in App");
});
