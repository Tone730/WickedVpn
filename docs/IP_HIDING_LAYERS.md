# IP-hiding layers (v0.3.9)

More ways to hide your IP, honestly labeled. **Only WireGuard tunnels inside
Wicked today.** Everything else is official-client detection, config
generation/validation, or a pinned bundle plan — Wicked never fakes a
connection and never resells third-party networks.

| Layer | Status | Speed cost | Sellable? |
|---|---|---|---|
| WireGuard (own/home) | tunnels today, handshake-verified | low | only your servers |
| Tor (official tor.exe) | bundle plan + torrc/bridge/onion tools | very high | never |
| Cloudflare WARP | official client detect/connect | low | never (Cloudflare terms prohibit providing a VPN service on its network; no location choice) |
| I2P | official router endpoints (4444/4447) | very high | never |
| Lokinet | official client guide | high | never |
| Nym mixnet | official app / SOCKS client | very high | never (paid third-party) |
| Shadowsocks / VLESS+REALITY / Hysteria2 | config import validated; engine bundle plan | low | only your servers |
| DNSCrypt | generated dnscrypt-proxy.toml | low | never (donated resolvers) |

## Tor bundle plan
Official Tor Expert Bundle from torproject.org only; verify the Tor Project
signature, pin SHA-256 in CI (same pattern as bundled WireGuard), extract
`tor.exe` + transports to `service/tor/`, launch with the generated
client-only torrc (SOCKS `127.0.0.1:9050`, DNS `127.0.0.1:9053`, bridges
obfs4/snowflake/webtunnel validated, injection refused), wait for
Bootstrapped 100% before saying ready, verify via check.torproject.org and
the IP pin moving to the exit. Tor is anonymity, not speed, and exits are
never Wicked locations.

## Stack builder
Settings → IP-hiding layers: pick layers, get errors (duplicates/unknown),
warnings (WARP route conflicts, Tor+I2P/Nym latency, DNSCrypt vs tunnel DNS),
ordered steps (WireGuard first, then Tor over SOCKS5h), an anonymity
**design estimate** (not measured), a speed label, and a sellable verdict
(only stacks made purely of your own servers).

## Engine bundle plan
shadowsocks-rust `sslocal` (Apache-2.0), Xray-core `xray` (MPL-2.0),
Hysteria `hysteria` (MIT), dnscrypt-proxy (ISC) — each pinned by version +
SHA-256 in CI, SOCKS5 inbound on loopback, configs generated only from
validated imports (AEAD only, `security=none` and `insecure=1` refused).

## Unproven
Windows install/render of v0.3.9; Tor/WARP/I2P/Nym live detection on John's
PC (needs the official clients installed); bundled tor.exe/engines (CI
pinning is the next step). Kill switch still gated.
