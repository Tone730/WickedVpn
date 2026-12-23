"use strict";
// Pure, testable helpers for keyless Cloudflare WARP provisioning.
// WARP's consumer tier registers a device with no account and no card, so a
// one-tap personal WireGuard profile can be generated locally. This module
// does NO network or crypto itself — it only shapes the request, parses the
// response, and assembles the WireGuard config. main.cjs does the actual
// X25519 keygen + HTTPS and then reuses the proven connect-wireguard path.
// Rules (same as the catalogue entry): personal own-use only, never a Wicked
// location, never sold. Cloudflare states WARP is not an identity-hiding VPN.

// Cloudflare bumps the required client version periodically and 403s stale
// ones. These mirror the current official 1.1.1.1 client (matches the
// maintained wgcf / warp-wireguard-gen tools as of 2025). If registration
// starts returning WARP_HTTP_403, bump API_VERSION + CF-Client-Version here.
const API_VERSION = "v0a2483";
const REG_URL = `https://api.cloudflareclient.com/${API_VERSION}/reg`;
const CF_CLIENT_VERSION = "a-6.81-2410012252.0";

// Headers mimic Cloudflare's official client so registration is accepted.
function warpRegHeaders() {
  return {
    "Content-Type": "application/json",
    "Accept": "application/json; charset=UTF-8",
    "User-Agent": "1.1.1.1/6.81",
    "CF-Client-Version": CF_CLIENT_VERSION,
  };
}

// Registration body. publicKeyB64 is the device's WireGuard public key.
function warpRegBody(publicKeyB64, nowIso) {
  if (!isWgKey(publicKeyB64)) throw new Error("WARP_BAD_PUBLIC_KEY");
  return JSON.stringify({
    key: publicKeyB64,
    install_id: "",
    fcm_token: "",
    tos: String(nowIso || new Date().toISOString()),
    model: "PC",
    type: "Android",
    locale: "en_US",
  });
}

function isWgKey(v) {
  return typeof v === "string" && /^[A-Za-z0-9+/]{43}=$/.test(v);
}

// A WARP endpoint host may arrive as "host:port", "host:0", or bare "host".
// Port 0 (Cloudflare's "any") and a missing port both become 2408.
function normalizeEndpoint(host) {
  const h = String(host || "").trim();
  if (!h) throw new Error("WARP_NO_ENDPOINT");
  if (/:0$/.test(h)) return h.replace(/:0$/, ":2408");
  if (/:\d+$/.test(h)) return h;
  return h + ":2408";
}

// Parse Cloudflare's /reg response into the bits a WireGuard config needs.
// Throws on anything malformed so the caller fails closed (never a fake
// "connected" with a broken profile).
function parseWarpReg(obj) {
  // The /reg response carries config at the top level; older API versions
  // wrapped it in `result`. Accept either so a shape change can't break us.
  const cfg = (obj && obj.config) || (obj && obj.result && obj.result.config);
  if (!cfg) throw new Error("WARP_REG_NO_CONFIG");
  const peer = cfg.peers && cfg.peers[0];
  const peerPublicKey = peer && peer.public_key;
  if (!isWgKey(peerPublicKey)) throw new Error("WARP_REG_BAD_PEER_KEY");
  const ep = peer.endpoint || {};
  const endpoint = normalizeEndpoint(ep.host || ep.v4 || ep.v6 || "");
  const addrs = (cfg.interface && cfg.interface.addresses) || {};
  const v4 = stripCidr(addrs.v4);
  const v6 = stripCidr(addrs.v6);
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(v4)) throw new Error("WARP_REG_NO_V4");
  return { peerPublicKey, endpoint, v4, v6 };
}

// Cloudflare may return interface addresses with or without a CIDR suffix.
function stripCidr(s) {
  return (typeof s === "string" ? s.trim() : "").replace(/\/\d+$/, "");
}

// Assemble a full-tunnel WireGuard config. No PostUp/PostDown hooks (the
// service validator rejects those), standard WARP MTU of 1280.
function assembleWarpConfig(o) {
  if (!isWgKey(o.privateKeyB64)) throw new Error("WARP_BAD_PRIVATE_KEY");
  if (!isWgKey(o.peerPublicKey)) throw new Error("WARP_BAD_PEER_KEY");
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(o.v4 || "")) throw new Error("WARP_BAD_V4");
  const hasV6 = typeof o.v6 === "string" && o.v6.length > 0;
  const address = hasV6 ? `${o.v4}/32, ${o.v6}/128` : `${o.v4}/32`;
  const allowed = hasV6 ? "0.0.0.0/0, ::/0" : "0.0.0.0/0";
  return [
    "[Interface]",
    `PrivateKey = ${o.privateKeyB64}`,
    `Address = ${address}`,
    "DNS = 1.1.1.1, 2606:4700:4700::1111",
    "MTU = 1280",
    "",
    "[Peer]",
    `PublicKey = ${o.peerPublicKey}`,
    `AllowedIPs = ${allowed}`,
    `Endpoint = ${normalizeEndpoint(o.endpoint)}`,
    "",
  ].join("\n");
}

// Extract the raw 32-byte curve25519 key from a Node DER export and base64 it.
// X25519 SPKI (public) is a 12-byte prefix + 32-byte key; PKCS8 (private) is
// a 16-byte prefix + 32-byte key. The raw key is always the trailing 32 bytes.
function rawKeyB64(der) {
  const buf = Buffer.isBuffer(der) ? der : Buffer.from(der);
  if (buf.length < 32) throw new Error("WARP_BAD_DER");
  return buf.subarray(buf.length - 32).toString("base64");
}

module.exports = {
  REG_URL, warpRegHeaders, warpRegBody, isWgKey,
  normalizeEndpoint, parseWarpReg, assembleWarpConfig, rawKeyB64,
};
