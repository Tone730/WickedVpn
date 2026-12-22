# Tor bundled + WARP detection + hardening (v0.4.0)

## Tor (bundled official tor.exe)
- CI (`ci/windows-build.yml`) downloads the official **Tor Expert Bundle
  16.0.4** for Windows x86_64 from dist.torproject.org, verifies the
  pinned SHA-256
  `a604c095282582fb7a466a47c945715f0ea148cbe8bbfe71a070970c702dbbd9`
  (from the Tor Project signed sums file) and fails the build on mismatch.
  `tor.exe`, its DLLs and `pluggable_transports/` land in
  `service-publish/tor/`, so they ship inside the installer next to the
  service. **John must re-paste `ci/windows-build.yml` into
  `.github/workflows/windows-build.yml` before merging**, or the build
  ships without Tor (Muse cannot push workflow files).
- Service (`Engine/ExternalLayers.cs`) starts tor.exe **client only**:
  fixed generated torrc, `ClientOnly 1`, SOCKS5 `127.0.0.1:9050`, DNS
  `127.0.0.1:9053`, never a relay/exit, no caller input in the config.
- Ready is reported only when tor logs **Bootstrapped 100%**
  (`tor-status` → `ready:100`). Starting/faulted/not-bundled are said
  plainly — never fake-connected. Tor is anonymity, not speed; never sell
  Tor exits as Wicked locations.

## WARP (official client detection in the service)
- `warp-status` IPC runs the official `warp-cli.exe` from its fixed
  Program Files location (`Cloudflare\Cloudflare WARP\`), never PATH,
  5s timeout, and parses connected/disconnected/connecting/not-installed/
  unknown. Wicked never bundles or impersonates WARP and never resells
  it — Cloudflare terms prohibit providing a VPN service on its network,
  and there is no location choice.

## More free tunnel sources
`src/lib/hardening.ts` catalogs 14 more routes (Psiphon, Lantern,
Snowflake/WebTunnel bridges, SoftEther/Firezone/Chisel/wstunnel/iodine
on your own server, NetBird/Twingate/OpenVPN Cloud free tiers, AdGuard
free, Hotspot Shield Basic) with card/account/official-app/sellable
flags and the honest catch for each. Third-party free = own use only;
sellable only on servers John controls.

## Protection hardening score
100 points across 8 checks (kill-switch proof, DNS inside, IPv6, WebRTC,
IP verdict HIDDEN, pinned binaries, no PATH binaries, access
enforcement). Points only for checks marked proven — the score never
assumes a pass. Kill switch stays gated until its proof harness passes
on John's PC.

## Unproven
Windows install/render, real Tor bootstrap + exit-IP pin move, and live
WARP detection on John's PC. Test: merge → re-paste workflow first →
install EXE → Settings → IP-hiding layers → Start Tor → Tor status until
`ready:100` → point a browser at SOCKS5h 127.0.0.1:9050 → IP pin moves
to a Tor exit. Check WARP with the official app installed.
