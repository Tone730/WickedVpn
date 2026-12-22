// v0.5.8 SERVER SETUP ONLY (John: "get the shit setup every possible way").
// Every route to a real server, exact steps, no dead ends. Proof recorded
// from Muse environment 2026-12-22 (see docs/SERVER_SETUP_ALL_WAYS.md):
// VpnHood server gen+listen+client profile OK, connect blocked by
// container netlink; Shadowsocks+Xray traffic PASS; backend PASS.
export const TS: Record<string, [string, string]> = {
  title: ["Get a server — every way", "Consigue un servidor — todas las formas"],
};
export interface SetupRoute { id: string; label: string; cost: string; needs: string;
  steps: string[]; command: string; thenConnect: string }
export const SETUP_ROUTES: SetupRoute[] = [
  { id: "free-import", label: "Free config import (Proton / hide.me / Windscribe) — fastest, no server",
    cost: "$0", needs: "Free account on provider site (own-use only, never sell on it)",
    steps: ["Open provider free WireGuard config page (links in Connect chooser)",
      "Download .conf for a free country", "In Wicked: Connect → Import free config → pick file",
      "Consent (no proven kill switch) → handshake verified → check IP moves"],
    command: "No command — Connect button in app", thenConnect: "WireGuard tunnel, exit IP = provider country" },
  { id: "tor-warp", label: "Tor / WARP — no server at all", cost: "$0", needs: "Nothing (Tor bundled; WARP official client)",
    steps: ["Connect → Start Tor now (bundled, Bootstrapped 100% = ready)",
      "Point apps at SOCKS5 127.0.0.1:9050 or system proxy", "Or install official WARP, Connect → WARP on"],
    command: "No command — Connect button in app", thenConnect: "Tor SOCKS5 (not full-device) / WARP nearest Cloudflare" },
  { id: "home-windows", label: "Home PC Windows WireGuard server (one-click script)",
    cost: "$0, no card", needs: "Windows PC stays on, router UDP port-forward, public IP (CGNAT breaks it)",
    steps: ["Run server/home-windows/Setup-WickedHomeServer.ps1 as Administrator",
      "Script: installs official WireGuard, generates keys, firewall UDP 51820, starts tunnel service, writes peer .conf",
      "Router: forward UDP 51820 → this PC; script prints public IP + CGNAT check",
      "Import peer .conf in Wicked on another device/network → handshake → IP = home IP"],
    command: "powershell -ExecutionPolicy Bypass -File Setup-WickedHomeServer.ps1",
    thenConnect: "Residential home IP tunnel; upload speed = ceiling" },
  { id: "vpnhood-home", label: "VpnHood server on home Windows PC (original engine)",
    cost: "$0, no card", needs: "Windows PC on, router forward 443 tcp+udp, public IP",
    steps: ["Run server/vpnhood/Setup-VpnHoodServer.ps1 as Administrator (official installer)",
      "Script generates access key (vh:…) — copy it once",
      "Router: forward 443 tcp+udp → this PC",
      "Wicked Settings → VpnHood panel: paste key → vault → consent → Connect → IP moves"],
    command: "powershell -ExecutionPolicy Bypass -File Setup-VpnHoodServer.ps1",
    thenConnect: "VpnHood tunnel to home IP; no proven kill switch yet" },
  { id: "oracle", label: "Oracle Cloud Always Free (own server, $0)",
    cost: "$0 Always Free", needs: "Card to verify identity (not charged), idle-reclaim risk, risky to sell on",
    steps: ["Create Always Free Ubuntu instance, note public IP",
      "Open UDP 51820 (+443 tcp/udp for VpnHood) in Oracle security list",
      "SSH in, run provision script (WireGuard) or VpnHood install.sh --yes",
      "Generate client config/access key, import in Wicked, IP moves; add to Admin directory"],
    command: "sudo bash server/deploy/provision-first-server.sh",
    thenConnect: "Own cloud location; 10TB/mo class egress" },
  { id: "vps", label: "Paid VPS (sellable route, ~$5/mo class)",
    cost: "~$5/mo", needs: "Payment to host; pick anti-DDoS host if selling",
    steps: ["Create Ubuntu VPS, note public IP", "Open UDP 51820 / 443",
      "Run provision-first-server.sh (WireGuard+backend+sync) or own-proxy install.sh <engine> --yes",
      "Verify script, import config/key, IP moves, enable in Admin"],
    command: "sudo bash server/deploy/provision-first-server.sh && sudo bash server/deploy/verify-server.sh",
    thenConnect: "Own location you can sell once backend+payments+lawyer done" },
  { id: "own-proxy", label: "Own-proxy pack (Shadowsocks/Xray/Hysteria/wstunnel/chisel on any Linux host)",
    cost: "$0 software + host", needs: "Linux host (home/Oracle/VPS); proxy ≠ full-device",
    steps: ["bash server/own-proxy/install.sh shadowsocks --yes (really downloads + systemd)",
      "Copy printed ss:// link once", "Wicked Connect → paste link → engine starts SOCKS5",
      "System proxy on → health check IP moves"],
    command: "bash server/own-proxy/install.sh shadowsocks --yes",
    thenConnect: "SOCKS5 proxy exit = your server IP (proven in Muse env 2026-12-22)" },
  { id: "backend-replit", label: "Backend/admin on Replit (John's existing account, no card)",
    cost: "$0 existing account", needs: "John one tap to create app + set ADMIN_TOKEN secret on Replit",
    steps: ["Muse creates Wicked backend app on Replit (approval tap)",
      "John sets ADMIN_TOKEN + DATA_FILE secrets in Replit (never in chat)",
      "Publish → /health shows version → Admin panel live",
      "Note: Replit/Cloudflare/Vercel cannot host UDP VPN tunnels — backend/admin only"],
    command: "One tap: approve Replit app creation", thenConnect: "Admin/grants/directory live; tunnel still needs a server route above" },
];
export function setupRoute(id: string) {
  const r = SETUP_ROUTES.find(x => x.id === id);
  return r ? { ok: true as const, route: r } : { ok: false as const, error: "Unknown setup route." };
}
export const PROOF_2026_12_22 = [
  { what: "VpnHood SERVER v9.1.902 (official)", result: "gen access key OK; start listening Tcp 0.0.0.0:443 + Udp 7056; 'Server is ready!'" },
  { what: "VpnHood CLIENT v9.1.900 (official)", result: "daemon listening 127.0.0.1:4700; profile add OK (WickedProof); locations US/*; connect blocked by container: nft netlink Operation not permitted — not a code failure" },
  { what: "Shadowsocks-rust server↔client", result: "PASS: curl via SOCKS5 127.0.0.1:11080 → target HTTP 200, 1650 bytes" },
  { what: "Xray VLESS server↔client", result: "PASS: curl via SOCKS5 127.0.0.1:11081 → target HTTP 200, 1650 bytes" },
  { what: "Wicked backend", result: "PASS: /health {ok,version 0.5.8}, /transparency, /admin/stats with token" },
  { what: "WireGuard kernel tunnel in Muse env", result: "NOT PROVEN here: no wg tools, container netlink/TUN restricted (same block as VpnHood connect)" },
] as const;
export const ORIGINAL_VPNHOOD_AUDIT = {
  had: "VpnHoodEngine adapter (VpnHoodClient+WinTun), DPAPI access-key vault, pinned NuGet 9.1.905, client-id handling",
  missing: "Kill-switch gate OFF (connect always rejected), no way to provision a key (no UI/IPC), no server install, no access key/server to connect to — baked-in engine with nothing to connect to",
  fixed: "v0.5.6 provision IPC+UI+consent connect+Linux server install; v0.5.8 Windows home server one-click + this wizard + proof",
} as const;
