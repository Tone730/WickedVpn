// v0.5.3: a lot of free tunnels, every one clickable and honest.
// Rules: legal own-use only, never sellable, never fake Wicked locations,
// no scraping unofficial lists, no abusing free tiers. Official
// config/import/detection routes only. If an engine start path is not wired
// end-to-end in the service, the entry says validate/guide — never a fake
// "connected". Connect only counts after a real handshake + IP check.
import { parseWireGuardConfig } from "./vpn-core.ts";
import { checkOpenVpnConnect, parseAmneziaWgConfig } from "./methods2.ts";
import { parseProxyUri } from "./ipmap.ts";
import { validateProxyUri } from "./methods3.ts";

export type TunnelAction =
  | "wg-import"    // pick .conf -> validate -> bundled WireGuard connect (handshake-verified)
  | "ovpn-import"  // pick .ovpn -> validate (script hooks refused) -> bundled OpenVPN connect
  | "awg-import"   // pick AmneziaWG .conf -> validate -> bundled AmneziaWG connect
  | "key-import"   // paste ss:// / vless:// / vmess:// / trojan:// / hysteria2:// -> validate + start bundled proxy engine (tuic validate-only)
  | "tor"          // start/stop bundled Tor now
  | "warp"         // official WARP client detect/connect/disconnect
  | "warp-wg"      // one-tap keyless WARP: generate a personal WG profile + connect (no account)
  | "detect"       // detect official app in fixed paths + official download link
  | "home"         // home-server wizard in Settings
  | "guide";       // official page + steps in-app (self-host / official app)

export type TunnelGroup = "owned" | "provider" | "alternative" | "experimental";
export const TUNNEL_GROUPS: { id: TunnelGroup; title: string; titleEs: string; note: string }[] = [
  { id: "owned", title: "Owned tunnels (yours)", titleEs: "Túneles propios (tuyos)",
    note: "WireGuard, home server, your Oracle/VPS, future Wicked servers. Only these can ever be sold — and only once really provisioned." },
  { id: "provider", title: "Provider tunnels (their free plans)", titleEs: "Túneles de proveedores (planes gratis)",
    note: "Official clients or configs YOU obtained from your own free account. Providers do not grant redistribution: never resell, never reuse their servers for customers, no scraped credentials." },
  { id: "alternative", title: "Alternative transports", titleEs: "Transportes alternativos",
    note: "OpenVPN, SoftEther, AmneziaWG, MASQUE (via official WARP), native IKEv2/SSTP — for networks where plain WireGuard is blocked." },
  { id: "experimental", title: "Experimental / anonymity", titleEs: "Experimental / anonimato",
    note: "VPN Gate, Tor, Shadowsocks, Xray, I2P/Nym/Lokinet, Psiphon/Lantern. Optional, never default, honest limits on each." },
];
export const REDISTRIBUTION_WARNING =
  "Providers don't grant redistribution. Official clients and user-authorized configs only — no scraping credentials, no silently reusing provider servers for customers. Connection manager ranking/failover is OFF by default.";
export interface FreeTunnel {
  id: string; name: string; action: TunnelAction; url: string; group: TunnelGroup;
  free: string;      // what is actually free
  limits: string;    // honest limits
  steps: string;     // how to get connected, plain words
  rank: number;      // fallback order, lower first
  sellable: false;   // third-party free is NEVER sellable
  warning?: string;
  detectId?: string; // official-app detection id (service fixed paths)
}

const GROUP_OF: Record<string, TunnelGroup> = {
  home: "owned", "wireguard-any": "owned", "oracle-own": "owned", "outline-ss": "owned",
  headscale: "owned", tailscale: "owned", netbird: "owned",
  "proton-wg": "provider", "windscribe-wg": "provider", "hideme-wg": "provider",
  "privado-wg": "provider", "calyx-ovpn": "provider", "riseup-ovpn": "provider",
  warp: "provider", tunnelbear: "provider",
  "openvpn-any": "alternative", softether: "alternative", "amnezia-awg": "alternative",
  tor: "experimental", "vpngate-ovpn": "experimental", "shadowsocks-ss": "experimental",
  "xray-vless": "experimental", hysteria2: "experimental", psiphon: "experimental",
  lantern: "experimental", i2p: "experimental", nym: "experimental", lokinet: "experimental",
};
const T = (t: Omit<FreeTunnel, "sellable" | "group"> & { group?: TunnelGroup }): FreeTunnel =>
  ({ ...t, sellable: false, group: t.group ?? GROUP_OF[t.id] ?? "experimental" });

export const FREE_TUNNELS: FreeTunnel[] = [
  T({ id: "proton-wg", name: "Proton VPN Free (WireGuard)", action: "wg-import", rank: 1,
    detectId: "proton", url: "https://account.protonvpn.com/downloads",
    free: "Free account, no card. Unlimited data on the free plan.",
    limits: "Free servers in a few countries, slower speeds, 1 device. Own use only.",
    steps: "Make a free Proton account → Downloads → WireGuard config → pick that .conf file here. Wicked connects it with bundled WireGuard." }),
  T({ id: "windscribe-wg", name: "Windscribe Free (WireGuard/OpenVPN)", action: "wg-import", rank: 2,
    detectId: "windscribe", url: "https://windscribe.com/getconfig/wireguard",
    free: "Free account with config downloads (WireGuard + OpenVPN).",
    limits: "Monthly data cap on free (more with a confirmed email), limited locations. Own use only.",
    steps: "Free Windscribe account → config generator → download WireGuard .conf (or OpenVPN .ovpn) → import it here." }),
  T({ id: "hideme-wg", name: "hide.me Free (WireGuard)", action: "wg-import", rank: 3,
    url: "https://hide.me/en/",
    free: "Free plan with manual WireGuard/OpenVPN setup.",
    limits: "Monthly data cap and few locations on free. Own use only.",
    steps: "Free hide.me account → manual setup / WireGuard config → download .conf → import it here." }),
  T({ id: "privado-wg", name: "PrivadoVPN Free (10 GB, config/app)", action: "wg-import", rank: 4,
    detectId: "privado", url: "https://privadovpn.com/",
    free: "10 GB high-speed data every 30 days, then Lite Mode; 12 server locations (official blog), email signup, no card. WireGuard/OpenVPN/IKEv2 in their app.",
    limits: "1 connection at a time; some locations virtual. Manual config only where Privado offers it on your account — otherwise official app. Own use only.",
    steps: "Free Privado account (email) → if manual WireGuard/OpenVPN config is offered, download + import here; else connect in the official Privado app and pick a free location." }),
  T({ id: "calyx-ovpn", name: "Calyx VPN (free, OpenVPN)", action: "ovpn-import", rank: 5,
    url: "https://calyx.net/",
    free: "Free VPN from the Calyx Institute, no account needed for the service.",
    limits: "Few locations, shared exit IPs, speed varies. Own use only.",
    steps: "Get the Calyx OpenVPN config from their official page/app → import the .ovpn here. Script hooks are refused for safety." }),
  T({ id: "riseup-ovpn", name: "Riseup VPN (free, OpenVPN)", action: "ovpn-import", rank: 6,
    url: "https://riseup.net/en/vpn",
    free: "Free, donation-funded, no account, open-source (Bitmask/LEAP), aimed at activists/journalists.",
    limits: "Limited locations/capacity; respect their mission and terms. Own use only.",
    steps: "Follow Riseup's official setup to get an OpenVPN config → import the .ovpn here." }),
  T({ id: "tor", name: "Tor (bundled, one click)", action: "tor", rank: 7,
    url: "https://www.torproject.org/",
    free: "Free, no account. Bundled Tor starts client-only from this app.",
    limits: "Slow; browser proxy (SOCKS5h 127.0.0.1:9050), not a full-device VPN. Exit nodes see unencrypted traffic.",
    steps: "Press Start Tor here, wait for Bootstrapped 100%, point your browser at SOCKS5h 127.0.0.1:9050." }),
  T({ id: "warp", name: "Cloudflare WARP (official app)", action: "warp", rank: 8,
    url: "https://one.one.one.one/",
    free: "Free official WARP client, unlimited data.",
    limits: "Not a privacy VPN: Cloudflare sees your traffic metadata; IP stays near your real location. Official client only, never resold.",
    steps: "Install the official 1.1.1.1/WARP app, then Connect WARP here (Wicked only drives the official warp-cli and reads its state back)." }),
  T({ id: "home", name: "Home server (your PC/router)", action: "home", rank: 9,
    url: "https://www.wireguard.com/",
    free: "Free, no card: your own machine is the server, residential IP.",
    limits: "Upload-speed ceiling, needs public IP + UDP port-forward (CGNAT breaks it), no DDoS protection. Personal/beta only.",
    steps: "Open the home-server wizard in Settings, forward the UDP port on your router, connect from anywhere." }),
  T({ id: "wireguard-any", name: "Any WireGuard .conf (own/provider)", action: "wg-import", rank: 10,
    url: "https://www.wireguard.com/",
    free: "WireGuard itself is free/open-source; works with any config you legitimately have.",
    limits: "You need a server or provider config; Wicked never invents one.",
    steps: "Pick any WireGuard .conf you own → validated (script hooks refused) → bundled WireGuard connects, handshake-verified." }),
  T({ id: "openvpn-any", name: "Any OpenVPN .ovpn (own/provider)", action: "ovpn-import", rank: 11,
    url: "https://openvpn.net/community/",
    free: "OpenVPN community edition is free/open-source; bundled engine connects your config.",
    limits: "You need a server/provider config. TAP/DCO-forcing configs are refused (WinTun only).",
    steps: "Pick an .ovpn you own → validated, script-security forced to 0 → bundled OpenVPN connects; Connected only after Initialization Sequence Completed." }),
  T({ id: "amnezia-awg", name: "AmneziaWG (self-hosted, obfuscated)", action: "awg-import", rank: 12,
    url: "https://amnezia.org/",
    free: "Amnezia is free/open-source; self-host on your own VPS/home box.",
    limits: "Needs your own server. Obfuscation helps on censored networks; not magic.",
    steps: "Set up Amnezia on your server → export the AmneziaWG config → import it here; bundled AmneziaWG connects." }),
  T({ id: "vpngate-ovpn", name: "VPN Gate public relays (manual .ovpn)", action: "ovpn-import", rank: 13,
    url: "https://www.vpngate.net/en/",
    free: "Free public relay servers run by volunteers (Univ. of Tsukuba project).",
    limits: "Volunteer-run, speeds/reliability vary, many relays are short-lived.",
    warning: "WARNING: VPN Gate relays log connections (their policy) and the operator is a stranger. Never use for anything sensitive. Manual download only — Wicked never scrapes their list.",
    steps: "On the official VPN Gate site, manually download an OpenVPN config for a relay you choose → import the .ovpn here." }),
  T({ id: "softether", name: "SoftEther VPN (free, own/Gate)", action: "guide", rank: 14,
    detectId: "softether", url: "https://www.softether.org/",
    free: "Free/open-source VPN software; can host your own server or use VPN Gate via its client.",
    limits: "Official client/server install; VPN Gate logging warning applies to public relays.",
    steps: "Install official SoftEther, host your own server or pick a Gate relay in its client. Or export an OpenVPN config and import it above." }),
  T({ id: "tunnelbear", name: "TunnelBear Free (official app)", action: "guide", rank: 15,
    detectId: "tunnelbear", url: "https://www.tunnelbear.com/",
    free: "2 GB/mo free (official help pages); more in censored countries via Bandwidth Program.",
    limits: "Country selection moved to paid (2025 official blog) — free connects automatically; no manual config import. Own use only.",
    steps: "Install the official TunnelBear app and connect there. Wicked does not drive or resell it." }),
  T({ id: "psiphon", name: "Psiphon (official app)", action: "detect", rank: 16,
    url: "https://psiphon.ca/",
    free: "Free, no account, many countries, built for censored networks — strong fallback when VPNs are blocked.",
    limits: "Official app only; provider can see traffic metadata — not a no-logs VPN. Own use only.",
    steps: "Install official Psiphon, then Detect here confirms it's present; connect inside Psiphon." }),
  T({ id: "lantern", name: "Lantern (official app)", action: "detect", rank: 17,
    url: "https://lantern.io/",
    free: "Free tier in official app; regional daily data limits, alternative connection methods, private-server option per Lantern.",
    limits: "Data-capped free tier; official app only, never bundled/driven/resold. Own use only.",
    steps: "Install official Lantern, then Detect here confirms it's present; connect inside Lantern." }),
  T({ id: "outline-ss", name: "Outline access key (ss://, own server)", action: "key-import", rank: 18,
    detectId: "outline", url: "https://getoutline.org/",
    free: "Outline is free/open-source software (not a VPN service): run your own Shadowsocks server, generate access keys in Outline Manager. Hosting is NOT automatically free — your VPS/home box costs what it costs (Oracle Always Free/home can be $0).",
    limits: "No official free access keys (beware scam key sites). Paste key + Connect runs bundled sslocal (SOCKS5 127.0.0.1:1080, proxy not full-device).",
    steps: "Run Outline Manager on your server → copy the ss:// access key → paste here → Connect. Point apps/system proxy at SOCKS5 127.0.0.1:1080, verify IP moves." }),
  T({ id: "shadowsocks-ss", name: "Shadowsocks ss:// (own server)", action: "key-import", rank: 19,
    url: "https://shadowsocks.org/",
    free: "Free/open-source protocol; bundled shadowsocks-rust engine is pinned in the build.",
    limits: "Needs your own server. SOCKS proxy, not full-device VPN. Bundled sslocal starts in-app (v0.5.5).",
    steps: "Paste an ss:// link for a server you own → Connect. SOCKS5 127.0.0.1:1080; verify IP moves." }),
  T({ id: "xray-vless", name: "Xray VLESS/VMess/Trojan link (own server)", action: "key-import", rank: 20,
    url: "https://github.com/XTLS/Xray-core",
    free: "Xray-core is free/open-source; bundled engine is pinned in the build.",
    limits: "Needs your own server; security=none/insecure links refused. Bundled Xray starts in-app (SOCKS5 127.0.0.1:10808).",
    steps: "Paste a vless:// / vmess:// / trojan:// link for a server you own → Connect. Verify IP moves." }),
  T({ id: "hysteria2", name: "Hysteria2 link (own server) · TUIC validate-only", action: "key-import", rank: 21,
    url: "https://v2.hysteria.network/",
    free: "Hysteria is free/open-source (QUIC-based, fast on lossy links); bundled engine pinned.",
    limits: "Needs your own server; insecure=1 refused. Bundled Hysteria2 starts in-app (SOCKS5 127.0.0.1:10809). TUIC has no bundled engine — validated only, no fake connect.",
    steps: "Paste a hysteria2:// link → Connect. tuic:// links validate here; connect those with sing-box/official client." }),
  T({ id: "i2p", name: "I2P (anonymity network)", action: "guide", rank: 22,
    detectId: "i2p", url: "https://geti2p.net/",
    free: "Free/open-source anonymity network, no account.",
    limits: "Not a VPN and not for clearnet browsing speed; local proxy 127.0.0.1:4444 after official install.",
    steps: "Install official I2P, start its router, use its local proxy. Wicked never bundles or resells it." }),
  T({ id: "nym", name: "Nym mixnet / NymVPN", action: "guide", rank: 23,
    url: "https://nymtech.net/",
    free: "Open-source mixnet; check their site for current free/paid terms.",
    limits: "Mixnet latency is high by design; official app only. Own use only.",
    steps: "Install the official Nym app and connect there." }),
  T({ id: "lokinet", name: "Lokinet (onion routing)", action: "guide", rank: 24,
    url: "https://lokinet.org/",
    free: "Free/open-source onion-routing network.",
    limits: "Smaller network, official client only; not a general-purpose VPN replacement.",
    steps: "Install official Lokinet and connect there." }),
  T({ id: "tailscale", name: "Tailscale Personal (free, your exit nodes)", action: "guide", rank: 25,
    detectId: "tailscale", url: "https://tailscale.com/",
    free: "Free personal plan: mesh between YOUR computers/servers — each can be an exit location (home, Oracle VM, friend/family box with permission). Strong candidate for owned locations.",
    limits: "Personal free = non-commercial (reported 6 users, unlimited user devices, 50 tagged resources — check official pricing); exit node must be a machine you own/control, WireGuard-based. Official app only; never sell access to your tailnet.",
    steps: "Install Tailscale on PC + exit machine → on exit: tailscale up --advertise-exit-node → approve in admin console → on PC: tailscale set --exit-node=<name>. Detect: run 'tailscale status' (copy button in Build-our-own-locations). Headscale = self-hosted control alternative." }),
  T({ id: "headscale", name: "Headscale (self-hosted control)", action: "guide", rank: 26,
    url: "https://headscale.net/",
    free: "Free/open-source self-hosted Tailscale control server.",
    limits: "Needs your own server + setup; you operate it, you secure it.",
    steps: "Host Headscale on your VPS/home box, point your Tailscale clients at it, use your own exit node." }),
  T({ id: "netbird", name: "NetBird (self-host / free cloud)", action: "guide", rank: 27,
    detectId: "netbird", url: "https://netbird.io/",
    free: "Cloud Free: up to 5 users + 100 machines, P2P encryption, routes/private DNS, exit nodes on every plan incl. free (official pricing). Self-host Community Edition free.",
    limits: "Exit must be a machine you own/control; enterprise features are commercial-license. Never sell access to your network.",
    steps: "Install official NetBird on PC + exit machine → add exit node route in dashboard → connect. Detect: 'netbird status'." }),
  T({ id: "oracle-own", name: "Your own free server (Oracle Always Free)", action: "guide", rank: 28,
    url: "https://www.oracle.com/cloud/free/",
    free: "Always Free VPS tier can host your own WireGuard server at $0.",
    limits: "Card required for identity verify (may ask; $0 if you stay in Always Free), idle reclaim risk, not safe to sell on. Home server is the only no-card route.",
    steps: "Create the Always Free VM, run the Wicked server pack (server/wireguard), then import the generated .conf above." }),
  T({ id: "amnezia-free", name: "Amnezia Free (no registration, split)", action: "guide", rank: 48, group: "provider",
    detectId: "amnezia", url: "https://amnezia.org/free",
    free: "Completely free, no registration, unlimited traffic, AmneziaWG (official page).",
    limits: "NOT full-device: only specific socially-important/blocked sites go through VPN, rest uses your real IP. No location choice (random/region). Some regions speed-capped. Official AmneziaVPN app only.",
    steps: "Install official AmneziaVPN → VPN by Amnezia → Amnezia Free → Connect there. For full-device, self-host Amnezia on your server and import its config above." }),
  T({ id: "urnetwork", name: "URnetwork Free (30 GiB/day, community exits)", action: "guide", rank: 49, group: "provider",
    detectId: "urnetwork", url: "https://ur.io/docs/free-vpn",
    free: "Verified official: 30 GiB/day free, no card, no ads, not a trial; 2 devices at once; whole-device in OS apps; open-source, Cure53-audited protocol (official docs).",
    limits: "Exits are community providers (residential devices) — quality varies; account required (instant account option); providing bandwidth is opt-in, never enable silently. Official app only.",
    warning: "Community exits see exit traffic metadata like any VPN exit. Not gaming-fast until benchmarked (latency/jitter/throughput/loss measured).",
    steps: "Install official URnetwork app → free account → connect there; pick country in app. Wicked monitors health via IP map after." }),
  T({ id: "vpnbook", name: "VPNBook Free (public servers, LOGS warning)", action: "wg-import", rank: 50, group: "experimental",
    url: "https://www.vpnbook.com/freevpn",
    free: "Free public OpenVPN/WireGuard/Outline servers: US, Canada, UK, Germany, France, Poland (official page). No signup; WireGuard configs expire in 7 days; shared OpenVPN password rotates every 1-2 weeks (get it from their page — never copied into Wicked).",
    limits: "Personal use only per their terms. Shared servers, busy at peak.",
    warning: "LOGS WARNING: VPNBook logs your IP address + connection time (official policy, deleted weekly/daily per page). NOT a default privacy choice — never sensitive use.",
    steps: "On official VPNBook page generate/download a WireGuard .conf (or OpenVPN .ovpn + current shared login from their page) → import here." }),
  T({ id: "peershield", name: "PeerShield Free (P2P community, AUDIT-NEEDED)", action: "guide", rank: 51, group: "experimental",
    url: "https://peershield.io/",
    free: "Claimed free/unlimited, no signup, community P2P exits (45+ countries claimed) — NOT independently verified.",
    limits: "Android-first; premium upsells exist. Bandwidth-sharing: when connected you help other users by sharing bandwidth (their store listing) — your IP may exit others' traffic.",
    warning: "EXPERIMENTAL / AUDIT-NEEDED: young service, no independent audit found. Do not integrate/trust for sensitive use until audited. Bandwidth-sharing warning applies.",
    steps: "Only via official app/store listing, eyes open. Wicked does not bundle, drive, or recommend it as default." }),
  T({ id: "vpnhood-own", name: "VpnHood (own server, access key)", action: "key-import", rank: 52, group: "alternative",
    url: "https://www.vpnhood.com/vpnhood-server/",
    free: "LGPL-2.1 open-source engine/client/server (audited); run VpnHood SERVER on your Oracle/home/VPS, connect with an access key. Wicked Core already has a VpnHood adapter (pinned NuGet, DPAPI vault) finished v0.5.6 with consent-gated connect (no proven kill switch yet).",
    limits: "WireGuard stays primary. LGPL compliance (notices, library source, relink/replace assemblies; share modifications to VpnHood itself) + lawyer review before selling. Never ship sample/shared keys.",
    steps: "Install VpnHood SERVER on one Linux VPS (server/vpnhood/README.md) → generate access key → paste in Settings v0.5.6 panel → DPAPI vault → consent → Connect VpnHood → IP moves." }),


  T({ id: "planet-guide", name: "Planet VPN Free (official app)", action: "guide", rank: 29, group: "provider",
    url: "https://freevpnplanet.com/free-vpn-servers/",
    free: "No data cap, no sign-up; 6 locations in 5 countries (US New York/Portland, UK, Germany, Netherlands, France) per official page.",
    limits: "Ads on free; official app only, no config import. Own use only.",
    steps: "Install official Planet VPN, pick a Free location, connect there." }),
  T({ id: "zoog-guide", name: "ZoogVPN Free (official app)", action: "guide", rank: 30, group: "provider",
    url: "https://zoogvpn.com/",
    free: "Reported 10 GB/mo, 5 locations (US, UK, Netherlands, Germany, Singapore), 1 device — check official page.",
    limits: "Official app; free protocols limited per provider. Own use only.",
    steps: "Free ZoogVPN account → official app → pick a free location." }),
  T({ id: "adguard-guide", name: "AdGuard VPN Free (official app)", action: "guide", rank: 31, group: "provider",
    url: "https://adguard-vpn.com/en/free-vpn.html",
    free: "3 GB/mo fast traffic, 10 locations advertised, 2 devices (official page).",
    limits: "Speed drops after 3 GB; locations not itemised officially. Official app/extension only.",
    steps: "Install official AdGuard VPN, connect free there." }),
  T({ id: "hotspot-guide", name: "Hotspot Shield Basic (free, official app)", action: "guide", rank: 32, group: "provider",
    url: "https://www.hotspotshield.com/",
    free: "Free Basic mode: US IP only, 1 device (official support page).",
    limits: "Ad-supported, daily data limit, no location choice. Own use only.",
    steps: "Install official Hotspot Shield, close the payment screen to stay on Basic, connect there." }),
  T({ id: "browsec-guide", name: "Browsec Free (browser extension)", action: "guide", rank: 33, group: "provider",
    url: "https://browsec.com/",
    free: "Free extension locations reported (Netherlands, Singapore, UK, US) — check official page.",
    limits: "Browser-only proxy/VPN; free speed limits. Own use only.",
    steps: "Install the official Browsec extension, pick a free location there." }),
  T({ id: "avira-guide", name: "Avira Phantom VPN Free (official app)", action: "guide", rank: 34, group: "provider",
    url: "https://www.avira.com/en/free-vpn",
    free: "500 MB/mo (1 GB with free Avira account) — emergency/public-Wi-Fi use.",
    limits: "Tiny data cap; nearest location. Official app only.",
    steps: "Install official Avira Phantom, connect free there." }),
  T({ id: "opera-guide", name: "Opera browser VPN (free, built-in)", action: "guide", rank: 35, group: "provider",
    url: "https://www.opera.com/features/free-vpn",
    free: "Free built into Opera browser; regional choice (Americas/Europe/Asia) per official page — check current terms.",
    limits: "Browser traffic only, not device-wide; it's a proxy-style VPN. Own use only.",
    steps: "Open Opera → Settings → VPN → enable and pick a region there." }),
  T({ id: "masque-warp", name: "MASQUE transport (via official WARP)", action: "warp", rank: 36, group: "alternative",
    url: "https://one.one.one.one/",
    free: "Cloudflare WARP uses MASQUE/QUIC in the official client — free.",
    limits: "Only through the official WARP client; Wicked never implements/resells Cloudflare's network.",
    steps: "Install official WARP, then Connect WARP here (official warp-cli, state read back)." }),
  T({ id: "native-ikev2", name: "IKEv2 / SSTP (Windows native, own server)", action: "guide", rank: 37, group: "alternative",
    url: "https://learn.microsoft.com/en-us/windows-server/remote/remote-access/vpn/vpn-ikev2-reconnect",
    free: "Built into Windows; connect to a server you own/run.",
    limits: "Needs your own IKEv2/SSTP server + credentials; password via env, never logged. Wired in Settings → Methods.",
    steps: "Settings → Methods → IKEv2/SSTP: enter your server, username, password → Connect." }),
  T({ id: "algo-own", name: "Algo VPN (self-host WireGuard/IPsec)", action: "guide", rank: 38, group: "owned",
    url: "https://github.com/trailofbits/algo",
    free: "Free/open-source (Trail of Bits) one-command personal VPN on your cloud/home box.",
    limits: "You operate the server; cloud costs/limits are yours.",
    steps: "Run Algo against your VPS/home, import the generated WireGuard config above." }),
  T({ id: "pivpn-own", name: "PiVPN (self-host on Raspberry Pi/home)", action: "guide", rank: 39, group: "owned",
    url: "https://www.pivpn.io/",
    free: "Free/open-source WireGuard/OpenVPN installer for Pi/home Linux.",
    limits: "Home upload ceiling + UDP port-forward; CGNAT breaks inbound.",
    steps: "Install PiVPN at home, forward UDP, import the client .conf above." }),
  T({ id: "wgeasy-own", name: "wg-easy (self-host WireGuard admin)", action: "guide", rank: 40, group: "owned",
    url: "https://github.com/wg-easy/wg-easy",
    free: "Free/open-source WireGuard + web admin (AGPL — run it, don't copy its code into Wicked).",
    limits: "Your server, your security; admin UI must not be public without auth/TLS.",
    steps: "Run wg-easy on your VPS/home, create a client, import its .conf above." }),
  T({ id: "pritunl-own", name: "Pritunl (self-host OpenVPN/WireGuard)", action: "guide", rank: 41, group: "owned",
    url: "https://pritunl.com/",
    free: "Free/open-source core server; some features are paid.",
    limits: "Heavier to operate; your server, your patching.",
    steps: "Host Pritunl, download your user profile (.ovpn/.conf), import it above." }),
  T({ id: "defguard-own", name: "Defguard (self-host WireGuard + MFA)", action: "guide", rank: 42, group: "owned",
    url: "https://defguard.net/",
    free: "Open-source core; check current free/paid split on official site.",
    limits: "Your server; enterprise features may be paid.",
    steps: "Host Defguard, enroll your device, import the WireGuard config above." }),
  T({ id: "firezone-own", name: "Firezone (self-host WireGuard access)", action: "guide", rank: 43, group: "owned",
    url: "https://www.firezone.dev/",
    free: "Open-source self-host option; cloud plans paid — check official terms.",
    limits: "Your gateway/server to operate and secure.",
    steps: "Self-host Firezone gateway, add your device, connect with its client/config." }),
  T({ id: "zerotier-own", name: "ZeroTier (mesh, own devices)", action: "guide", rank: 44, group: "owned",
    detectId: "zerotier", url: "https://www.zerotier.com/",
    free: "Free personal tier reported 10 devices / 1 network — check official pricing for current limits.",
    limits: "Mesh, not a public VPN exit unless you set up your own gateway node with routing/NAT. Official client; never sell network access.",
    steps: "Install official ZeroTier, join your network, set up a user-owned gateway for internet exit. Detect: 'zerotier-cli info'." }),
  T({ id: "nebula-own", name: "Nebula (self-host overlay)", action: "guide", rank: 45, group: "owned",
    url: "https://github.com/slackhq/nebula",
    free: "Free/open-source overlay network (Slack) for your own machines.",
    limits: "You run lighthouse + certs; overlay, not a public exit by itself.",
    steps: "Set up Nebula lighthouse/hosts on your machines; use your own exit node for internet routing." }),
  T({ id: "yggdrasil-own", name: "Yggdrasil (self-host overlay)", action: "guide", rank: 46, group: "owned",
    url: "https://yggdrasil-network.github.io/",
    free: "Free/open-source encrypted overlay; peer with nodes you trust.",
    limits: "Experimental overlay, not a general VPN exit.",
    steps: "Install official Yggdrasil, peer with your own nodes." }),
  T({ id: "netmaker-own", name: "Netmaker (self-host WireGuard mesh)", action: "guide", rank: 47, group: "owned",
    url: "https://www.netmaker.io/",
    free: "Open-source self-host core; check current free/paid split.",
    limits: "Your server/control plane to operate.",
    steps: "Self-host Netmaker, add nodes, use your own egress gateway." }),
  // v0.8: keyless secondary paths — zero account, zero card, own use only.
  T({ id: "warp-wg", name: "Cloudflare WARP — one-tap keyless (no account)", action: "warp-wg", rank: 53, group: "provider",
    url: "https://developers.cloudflare.com/warp-client/get-started/",
    free: "One tap, no account, no card, unlimited data. Wicked generates a personal WARP WireGuard profile and connects it with the bundled engine.",
    limits: "Nearest Cloudflare edge only — no country choice, no port forwarding. Cloudflare states WARP is not an identity-hiding VPN, and their terms forbid using WARP to provide a VPN/proxy service, so it can never be a Wicked location or be sold.",
    warning: "Personal own-use only — never a Wicked location, never resold. Cloudflare's terms prohibit providing a VPN/proxy service on WARP.",
    steps: "Tap Connect — Wicked registers a device with Cloudflare (keyless), builds a personal WireGuard profile and connects it. Connected only counts after a real handshake and your IP moves on the map." }),
  T({ id: "freeopenvpn", name: "FreeOpenVPN.org public servers (no account)", action: "guide", rank: 54, group: "experimental",
    url: "https://www.freeopenvpn.org/",
    free: "Public free OpenVPN servers in several countries, no sign-up.",
    limits: "Shared username/password posted publicly and rotated daily; strangers run the servers; LOGS likely; speeds vary; often blocked. Never for banking or any sensitive login.",
    warning: "Shared public credentials + likely logs. Casual own-use only — never sold, never for sensitive accounts. Wicked does not scrape their list.",
    steps: "Pick a country on freeopenvpn.org, download its .ovpn and read that day's login, then import the .ovpn under 'Any OpenVPN'." }),
];

export const FREE_TUNNEL_FALLBACK: string[] =
  [...FREE_TUNNELS].sort((a, b) => a.rank - b.rank).map(t => t.id);
export const freeTunnelById = (id: string) => FREE_TUNNELS.find(t => t.id === id) ?? null;
export const FREE_TUNNEL_NOTE =
  "Every path here is real and own-use only — third-party free networks are never Wicked locations and never sold. Connected only counts after a real handshake and your IP actually moves on the map.";

export type ImportKind = "wireguard" | "openvpn" | "amneziawg" | "shadowsocks" | "proxy-uri" | "unknown";
export function detectImportKind(text: string): ImportKind {
  const t = String(text ?? "").trim();
  if (/^ss:\/\//i.test(t)) return "shadowsocks";
  if (/^(vless|vmess|trojan|hysteria2|hy2|tuic):\/\//i.test(t)) return "proxy-uri";
  if (/^\s*(client|dev\s|remote\s|proto\s)/m.test(t) && !/\[Interface\]/.test(t)) return "openvpn";
  if (/\[Interface\]/.test(t) && /^\s*(Jc|Jmin|Jmax|S1|S2|H1|H2|H3|H4)\s*=/m.test(t)) return "amneziawg";
  if (/\[Interface\]/.test(t) && /\[Peer\]/.test(t)) return "wireguard";
  return "unknown";
}

export interface ImportVerdict { kind: ImportKind; ok: boolean; detail: string; connectVia: string | null }
/** Validate any imported config/key. Secrets are never echoed in detail. */
export function validateImport(text: string): ImportVerdict {
  const kind = detectImportKind(text);
  const t = String(text ?? "").trim();
  switch (kind) {
    case "wireguard": {
      if (/^\s*(PreUp|PostUp|PreDown|PostDown)\s*=/m.test(t))
        return { kind, ok: false, connectVia: null, detail: "Refused: script hooks (PreUp/PostUp/…) are never run. Remove those lines." };
      const v = parseWireGuardConfig(t);
      return v.ok
        ? { kind, ok: true, connectVia: "connectWireGuard", detail: `Valid WireGuard config → ${v.summary?.endpoint ?? "endpoint in config"}. Bundled WireGuard will connect; Connected only after a real handshake.` }
        : { kind, ok: false, connectVia: null, detail: "Refused: " + v.errors.join("; ") };
    }
    case "amneziawg": {
      const v = parseAmneziaWgConfig(t);
      return v.ok
        ? { kind, ok: true, connectVia: "amneziaStart", detail: `Valid AmneziaWG config → ${v.endpoint ?? "endpoint in config"}. Bundled AmneziaWG will connect.` }
        : { kind, ok: false, connectVia: null, detail: "Refused: " + (v.error ?? "invalid AmneziaWG config") };
    }
    case "openvpn": {
      const v = checkOpenVpnConnect(t);
      return v.ok
        ? { kind, ok: true, connectVia: "openVpnStart", detail: `Valid OpenVPN config → ${v.remote}:${v.port}/${v.proto}. ${v.note}` }
        : { kind, ok: false, connectVia: null, detail: "Refused: " + v.error };
    }
    case "shadowsocks":
    case "proxy-uri": {
      // v0.5.5: bundled sslocal/xray/hysteria actually start via the
      // service. TUIC has no bundled engine — validate-only, honestly.
      if (/^tuic:\/\//i.test(t)) {
        const v = parseProxyUri(t);
        return v.ok
          ? { kind, ok: true, connectVia: null, detail: `Valid TUIC link → ${v.host}:${v.port}. No TUIC engine is bundled — connect with sing-box/official client; Wicked will not fake it.` }
          : { kind, ok: false, connectVia: null, detail: "Refused: " + v.error };
      }
      const v = validateProxyUri(t);
      return v.ok && v.kind
        ? { kind, ok: true, connectVia: `proxyStart:${v.kind}`,
            detail: `${v.detail} Proxy only, not full-device — verify your IP moves (health check) before trusting it.` }
        : { kind, ok: false, connectVia: null, detail: v.detail };
    }
    default: {
      const vh = validateVpnHoodAccessKey(t);
      if (vh.ok) return { kind: "proxy-uri", ok: true, connectVia: null, detail: vh.detail };
      return { kind, ok: false, connectVia: null,
        detail: "Unrecognized. Import a WireGuard .conf, AmneziaWG .conf, OpenVPN .ovpn, or paste an ss:// / vless:// / vmess:// / trojan:// / hysteria2:// / tuic:// link or VpnHood access key you obtained yourself." };
    }
  }
}
/** VpnHood access keys are opaque tokens from YOUR server. Format-check only;
 *  the key is never echoed, stored by the UI, or sent anywhere. */
export function validateVpnHoodAccessKey(text: string): { ok: boolean; detail: string } {
  const t = String(text ?? "").trim();
  if (t.length < 40 || t.length > 4096 || /\s/.test(t) || !/^(vh:)?[A-Za-z0-9+/=_\-.]+$/.test(t))
    return { ok: false, detail: "Not a VpnHood access-key shape (single opaque token from your own VpnHood SERVER)." };
  return { ok: true, detail: "VpnHood access-key shape OK (key not shown/stored). Save it in Settings → v0.5.6 panel → DPAPI vault, tick consent, Connect VpnHood, verify IP moves. No proven kill switch yet." };
}

const S14 = {
  en: { title: "Free tunnels — pick a real path", note: FREE_TUNNEL_NOTE, importBtn: "Import & connect",
    pasteBtn: "Connect", official: "Official page", startTor: "Start Tor", stopTor: "Stop Tor",
    warpConnect: "Connect WARP", warpDisconnect: "Disconnect WARP", detect: "Detect installed",
    homeBtn: "Open home-server wizard", stepsBtn: "How it works", free: "Free", limits: "Limits",
    fallback: "Fallback order (best first)" },
  es: { title: "Túneles gratis — elige una ruta real", note: "Cada ruta es real y solo para uso propio; las redes gratis de terceros nunca son ubicaciones Wicked ni se venden. Conectado solo cuenta tras un handshake real y que tu IP se mueva en el mapa.",
    importBtn: "Importar y conectar", pasteBtn: "Conectar", official: "Página oficial",
    startTor: "Iniciar Tor", stopTor: "Detener Tor", warpConnect: "Conectar WARP",
    warpDisconnect: "Desconectar WARP", detect: "Detectar instalado",
    homeBtn: "Abrir asistente de servidor casero", stepsBtn: "Cómo funciona", free: "Gratis",
    limits: "Límites", fallback: "Orden de respaldo (mejor primero)" },
} as const;
export const t14 = (lang: string, k: keyof typeof S14.en) => (S14 as any)[lang]?.[k] ?? S14.en[k];

// John's priority order (2026-12-22): provider-independent connection engine,
// one interface. Ranking/failover automation stays OFF by default.
export const CONNECTION_PRIORITY = [
  { n: 1, id: "wireguard-any", label: "WireGuard — fast primary protocol (owned/provider configs)" },
  { n: 2, id: "warp", label: "Cloudflare WARP — free alternative (official client)" },
  { n: 3, id: "tailscale", label: "Tailscale — your exit nodes" },
  { n: 4, id: "netbird", label: "NetBird — private network + routes/exit" },
  { n: 5, id: "amnezia-awg", label: "AmneziaWG — alternative obfuscated protocol" },
  { n: 6, id: "privado-wg", label: "PrivadoVPN Free — provider (10 GB/30 days)" },
  { n: 7, id: "zerotier-own", label: "ZeroTier — user gateways" },
  { n: 8, id: "outline-ss", label: "Outline — Shadowsocks, own server/access keys" },
  { n: 9, id: "tunnelbear", label: "TunnelBear Free — provider (2 GB/mo)" },
  { n: 10, id: "amnezia-free", label: "Amnezia Free — selective/split, no registration" },
] as const;
export const ENGINE_ARCHITECTURE =
  "Providers (WARP/Proton/Windscribe/Privado/hide.me) · Protocols (WireGuard/AmneziaWG/OpenVPN/Shadowsocks) · Private networks (Tailscale/NetBird/ZeroTier) · Owned (home/free-tier VPS/Wicked servers) → one connection-manager interface → Windows tunnel/routing engine (DNS, IPv4/IPv6, WFP kill switch, leak protection).";
