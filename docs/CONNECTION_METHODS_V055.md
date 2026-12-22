# v0.5.5 — connection methods audit + proxy engines wired

John (2026-12-22): "keep adding more connection methods… make sure all
the other methods we got actually work… add whatever is needed for them
to fully work."

## What was wrong

Shadowsocks/Xray/Hysteria2 binaries were bundled (pinned, SHA-256 in
CI) but **validate-only**: paste a key, get "engine auto-start is not
wired yet". Catalog entries existed; the start path didn't. Same class
of failure as the dead Connect button.

## Now wired end-to-end (UI → preload → IPC → service → binary)

| Method | Engine | Proof of "ready" | Scope |
|---|---|---|---|
| WireGuard .conf | bundled wireguard.exe | real handshake | full-device |
| Home server | bundled wireguard.exe | service up | exit for other devices |
| OpenVPN .ovpn | bundled openvpn.exe + WinTun | Initialization Sequence Completed | full-device |
| AmneziaWG .conf | bundled amneziawg.exe | nonzero handshake | full-device |
| IKEv2 / SSTP | Windows RAS | Windows reports Connected | full-device |
| Tor + bridges | bundled tor.exe | Bootstrapped 100% | SOCKS5h 127.0.0.1:9050 proxy |
| **Shadowsocks ss://** | **bundled sslocal.exe** | **SOCKS5 greeting answered** | **SOCKS5 127.0.0.1:1080 proxy** |
| **Xray VLESS/VMess/Trojan** | **bundled xray.exe** | **SOCKS5 greeting answered** | **SOCKS5 10808 + HTTP 10810 proxy** |
| **Hysteria2** | **bundled hysteria.exe** | **SOCKS5 greeting answered** | **SOCKS5 10809 + HTTP 10811 proxy** |
| WARP/MASQUE | official warp-cli (fixed path) | warp-cli status read back | full-device, own use only |

New IPC: `proxy-start` / `proxy-status` / `proxy-stop`
(`layerConfig` = `{"kind","uri"}` for start, kind for status/stop).
Service (`ExternalLayers.cs`) re-validates every link (mirrors
`src/lib/methods3.ts`): AEAD-only ss ciphers, ss plugins refused,
VLESS `security=none` refused, REALITY needs `pbk`,
`allowInsecure=1`/`insecure=1` refused, Trojan/Hysteria2 passwords
8+. Config files (contain credentials) live under
`ProgramData\WickedVpn\proxy-<kind>\`, deleted on stop and on service
shutdown (`IDisposable` also stops Tor/OpenVPN children — no orphans).
Secrets never logged/echoed; UI clears the pasted link on success.

**Honest scope:** proxy engines protect only traffic pointed at their
local SOCKS5/HTTP port (per-app proxy or Windows manual proxy — guide
in Settings → Proxy engines). "Ready" = local proxy answers; it does
NOT prove the remote server works. Protected only counts after the
IP-move health check. No fake connected state anywhere.

## Official-client / guide (labeled exactly that, working action)

- Providers (Proton/Windscribe/hide.me/Privado/TunnelBear/URnetwork/
  Psiphon/Lantern/…): config import where allowed, else detect +
  official app. Own use only, never Wicked locations, never resold.
- Mesh (Tailscale/NetBird/ZeroTier/Headscale exit nodes, SoftEther):
  detect official app + guide.
- VpnHood (original engine): access-key validation + DPAPI vault
  guide; fails closed until kill-switch proof.
- TUIC: validate-only (no TUIC engine bundled; Xray has none).
- DoH/DoT, HE.net IPv6 broker, Cloudflare Tunnel/Access,
  frp/rathole/chisel/wstunnel, iodine (experimental warning):
  guide entries with official links in Settings.

The in-app methods matrix (`METHODS_MATRIX` in `src/lib/methods3.ts`)
is test-enforced: a method may claim "fully wired" only if its IPC
command exists in `WickedPipeServer.cs`; guide entries may not claim
an IPC command. CI bundling of every engine binary is asserted too.

## Still not code (unchanged, honest)

Install/handshake/IP-pin proof on John's PC, first real Wicked
server, deployed backend, kill-switch proof + Mullvad benchmark
(keep paying $5/mo until ours passes), Stripe/PayPal, lawyer,
signing, audit, native mobile. Proxy methods need a server/account
John owns — no free public ss/vless/hysteria servers are bundled or
scraped.
