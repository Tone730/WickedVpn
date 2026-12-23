import test from "node:test"; import assert from "node:assert";
import { createRequire } from "node:module";
import crypto from "node:crypto";
const require = createRequire(import.meta.url);
const warp = require("../warp-core.cjs");

const KEY = "A".repeat(43) + "=";
const PEER = "B".repeat(43) + "=";

test("registration request mirrors the current official 1.1.1.1 client", () => {
  assert.match(warp.REG_URL, /\/v0a2483\/reg$/);
  const headers = warp.warpRegHeaders();
  assert.equal(headers["CF-Client-Version"], "a-6.81-2410012252.0");
  assert.match(headers["User-Agent"], /1\.1\.1\.1/);
  assert.match(headers["Accept"], /application\/json/);
  const body = JSON.parse(warp.warpRegBody(KEY, "2026-01-01T00:00:00Z"));
  assert.equal(body.key, KEY);
  assert.equal(body.tos, "2026-01-01T00:00:00Z");
  assert.equal(body.install_id, "");
  assert.equal(body.type, "Android");
  assert.throws(() => warp.warpRegBody("not-a-key"), /PUBLIC_KEY/);
});

test("endpoint normalization fills in the WARP port", () => {
  assert.equal(warp.normalizeEndpoint("engage.cloudflareclient.com"), "engage.cloudflareclient.com:2408");
  assert.equal(warp.normalizeEndpoint("162.159.192.1:0"), "162.159.192.1:2408");
  assert.equal(warp.normalizeEndpoint("162.159.192.1:2408"), "162.159.192.1:2408");
  assert.throws(() => warp.normalizeEndpoint(""), /ENDPOINT/);
});

test("parse the real top-level /reg response, CIDR suffixes stripped", () => {
  const resp = { config: {
    peers: [{ public_key: PEER, endpoint: { host: "engage.cloudflareclient.com:0", v4: "162.159.192.1:0" } }],
    interface: { addresses: { v4: "172.16.0.2/32", v6: "2606:4700:110:8a1b::1/128" } },
  } };
  const p = warp.parseWarpReg(resp);
  assert.equal(p.peerPublicKey, PEER);
  assert.equal(p.endpoint, "engage.cloudflareclient.com:2408");
  assert.equal(p.v4, "172.16.0.2");
  assert.ok(p.v6.includes(":") && !p.v6.includes("/"));
});

test("parse still accepts the legacy result-wrapped shape", () => {
  const resp = { result: { config: {
    peers: [{ public_key: PEER, endpoint: { host: "h:2408" } }],
    interface: { addresses: { v4: "172.16.0.2" } },
  } } };
  assert.equal(warp.parseWarpReg(resp).v4, "172.16.0.2");
});

test("parse fails closed on malformed responses", () => {
  assert.throws(() => warp.parseWarpReg({}), /NO_CONFIG/);
  assert.throws(() => warp.parseWarpReg({ config: { peers: [{ public_key: "short" }], interface: { addresses: { v4: "172.16.0.2" } } } }), /PEER_KEY/);
  assert.throws(() => warp.parseWarpReg({ config: { peers: [{ public_key: PEER, endpoint: { host: "h:2408" } }], interface: { addresses: {} } } }), /NO_V4/);
});

test("assembled config is a valid full-tunnel WireGuard profile, no script hooks", () => {
  const cfg = warp.assembleWarpConfig({ privateKeyB64: KEY, v4: "172.16.0.2", v6: "2606:4700:110:8a1b::1", peerPublicKey: PEER, endpoint: "engage.cloudflareclient.com:2408" });
  assert.match(cfg, /\[Interface\]/); assert.match(cfg, /\[Peer\]/);
  assert.match(cfg, /AllowedIPs = 0\.0\.0\.0\/0, ::\/0/);
  assert.match(cfg, /Endpoint = engage\.cloudflareclient\.com:2408/);
  assert.match(cfg, /MTU = 1280/);
  assert.ok(!/PostUp|PostDown/.test(cfg), "no script hooks (service would reject)");
  // v4-only still produces a valid v4 full-tunnel
  const v4only = warp.assembleWarpConfig({ privateKeyB64: KEY, v4: "172.16.0.2", v6: "", peerPublicKey: PEER, endpoint: "h:2408" });
  assert.match(v4only, /AllowedIPs = 0\.0\.0\.0\/0\n/);
  assert.throws(() => warp.assembleWarpConfig({ privateKeyB64: "bad", v4: "172.16.0.2", peerPublicKey: PEER, endpoint: "h" }), /PRIVATE_KEY/);
});

test("rawKeyB64 extracts the 32-byte curve25519 key from real Node X25519 DER", () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("x25519");
  const pub = warp.rawKeyB64(publicKey.export({ type: "spki", format: "der" }));
  const priv = warp.rawKeyB64(privateKey.export({ type: "pkcs8", format: "der" }));
  assert.ok(warp.isWgKey(pub), "public key is a 32-byte base64 WG key");
  assert.ok(warp.isWgKey(priv), "private key is a 32-byte base64 WG key");
  assert.notEqual(pub, priv);
});
