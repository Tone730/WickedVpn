# More methods (v0.4.2)

Settings → IP-hiding layers → "More methods: bridges, WARP, engines".

## Tor bridges UI
- Presets: Snowflake, WebTunnel, obfs4, meek_lite — with official
  bridges.torproject.org links. Wicked never scrapes bridge lists.
- Paste one bridge line per line (max 10). Every line is validated in the
  UI **and again in the service** (transport allowlist, host:port, no
  injection characters); any bad line refuses the whole start.
- "Start Tor with bridges" writes a client-only torrc with `UseBridges 1`,
  `Bridge …` lines, and `ClientTransportPlugin` pointing at the bundled
  `pluggable_transports` (lyrebird for obfs4/webtunnel/meek_lite,
  snowflake-client for Snowflake). Ready only at Bootstrapped 100%.

## WARP connect/disconnect (official client)
- Buttons ask the **official** Cloudflare client via `warp-cli
  connect/disconnect` from its fixed Program Files path (never PATH),
  then read `warp-cli status` back and report only that.
- Not installed = said plainly. Cloudflare terms prohibit providing a VPN
  service on its network: own use only, no location choice, never resold,
  never a Wicked location.

## Psiphon / Lantern detection
- Fixed-path detection only (`psiphon:installed,lantern:not-found` — no
  paths or user data). Official apps only; never bundled, driven, or
  resold. Both are own-use circumvention tools, not no-logs VPNs.

## Bundled engines (pinned CI)
| Engine | Version | License | SOCKS | Needs |
|---|---|---|---|---|
| shadowsocks-rust `sslocal.exe` | v1.25.0 | Apache-2.0 | 1080 | your ss:// server (AEAD) |
| Xray-core `xray.exe` (+geoip/geosite) | v26.11.9 | MPL-2.0 | 10808 | your VLESS+REALITY server |
| Hysteria2 `hysteria.exe` | app/v2.14.1 | MIT | 10809 | your Hysteria2 server |

Versions + SHA-256 are pinned in `src/lib/engines.ts` and
`ci/windows-build.yml`; CI fails on mismatch and bundles into
`service-publish/engines/`. "Check bundled engines" reports
bundled/missing per engine. **Bundled ≠ tunnel**: each engine still needs
a server config you own plus a real handshake and IP-pin check before it
counts as hiding your IP. Third-party free networks stay own-use only.

> ⚠️ Workflow step: John must re-paste `ci/windows-build.yml` into
> `.github/workflows/windows-build.yml` before merging, or the EXE ships
> without the bundled engines (same catch as PR #17/#25).
