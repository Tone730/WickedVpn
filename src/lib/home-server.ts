// Home-server WireGuard config generation. Pure + testable.
// Keys are generated in the renderer with WebCrypto X25519 and never leave
// the device except inside the .conf files the user downloads themselves.
export type WgKeyPair = { privateKey: string; publicKey: string };
export type HomeServerInput = {
  endpointHost: string; // public IP or DDNS hostname of the home connection
  port: number;
  dns: string;
};
export function validateHomeServer(input: HomeServerInput): string | null {
  const host = input.endpointHost.trim();
  if (!host) return "Enter your home public IP or DDNS hostname.";
  if (!/^[a-zA-Z0-9.-]+$/.test(host) || host.includes("..") || host.startsWith(".") || host.startsWith("-"))
    return "Endpoint must be a hostname or IP — no scheme, spaces or path.";
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.)/.test(host))
    return "That is a private LAN address. Use your public IP or DDNS hostname, and forward the UDP port on your router.";
  if (!Number.isInteger(input.port) || input.port < 1 || input.port > 65535)
    return "Port must be between 1 and 65535 (51820 is standard).";
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(input.dns.trim()))
    return "DNS must be an IPv4 address, e.g. 1.1.1.1.";
  return null;
}
const KEY_RE = /^[A-Za-z0-9+/]{43}=$/;
export function isWgKey(v: string): boolean { return KEY_RE.test(v); }

export function buildHomeServerConfigs(input: HomeServerInput, server: WgKeyPair, client: WgKeyPair) {
  const host = input.endpointHost.trim();
  const serverConf = [
    "# WICKED VPN home server — run this on the home PC (WireGuard for Windows:",
    "# Add Tunnel > Add empty tunnel, paste this, Activate).",
    `# Router: forward UDP ${input.port} to this PC. If your ISP uses CGNAT this will not work.`,
    "[Interface]",
    `PrivateKey = ${server.privateKey}`,
    "Address = 10.66.66.1/24",
    `ListenPort = ${input.port}`,
    "",
    "[Peer]",
    "# your phone / laptop client",
    `PublicKey = ${client.publicKey}`,
    "AllowedIPs = 10.66.66.2/32",
    "",
  ].join("\n");
  const clientConf = [
    "# WICKED VPN home client — import into the WireGuard app on your phone/laptop.",
    "[Interface]",
    `PrivateKey = ${client.privateKey}`,
    "Address = 10.66.66.2/32",
    `DNS = ${input.dns.trim()}`,
    "",
    "[Peer]",
    `PublicKey = ${server.publicKey}`,
    `Endpoint = ${host}:${input.port}`,
    "AllowedIPs = 0.0.0.0/0",
    "PersistentKeepalive = 25",
    "",
  ].join("\n");
  return { serverConf, clientConf };
}

function b64(bytes: Uint8Array): string {
  let s = "";
  bytes.forEach(b => { s += String.fromCharCode(b); });
  return btoa(s);
}
/** Real X25519 keypair via WebCrypto (Electron/Chromium). Throws if unsupported. */
export async function generateWgKeyPair(): Promise<WgKeyPair> {
  const pair = await crypto.subtle.generateKey({ name: "X25519" } as AlgorithmIdentifier, true, ["deriveBits"]) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  const priv = pkcs8.slice(pkcs8.length - 32); // raw X25519 scalar is the tail of PKCS#8
  if (pub.length !== 32 || priv.length !== 32) throw new Error("KEYGEN_FAILED");
  return { privateKey: b64(priv), publicKey: b64(pub) };
}
