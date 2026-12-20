# WICKED VPN

A privacy-first Windows desktop VPN and networking client, built around a polished React interface and a separately enforced system service.

**Current status:** active early development. The repository now contains a multi-page desktop UI, local proxy-profile organizer, illustrative server directory, preferences, brand assets and a documented engine integration path. It does **not** yet establish a VPN tunnel, enforce a kill switch, or provide production network privacy.

## Run the UI

Requirements: Node.js 20.19+ or 22.12+, npm.

```bash
npm install
npm run dev
npm run build
```

## Current modules
- Overview dashboard with explicit disconnected / engine-not-configured state.
- Locations directory with search, region filters and locally selected destination. Server rows are sample data, not live endpoints.
- Proxy Manager with local in-session profile creation and removal. No proxy traffic is routed yet; credentials and subscriptions are not implemented.
- Security center documenting the system-level protections that must be implemented by the privileged service.
- Local UI preferences. Startup registration and durable settings storage are not yet connected.
- Original Wicked SVG mark and favicon.

## Architecture direction
- Renderer: React + TypeScript; never treats UI state as proof of network protection.
- Windows service: privileged connection, firewall, DNS and tunnel enforcement; must survive renderer crashes.
- Engine adapter: initial feasibility target is VpnHood on Windows, with WireGuard and sing-box evaluated as separate adapters.
- IPC: narrow, authenticated local interface with typed requests, service-side validation and explicit state events.
- Secrets: Windows Credential Manager / DPAPI-backed storage; never log access keys or proxy credentials.

## Engineering rules
1. Do not show “protected” unless the service confirms an active tunnel and enforcement.
2. Kill-switch policy must survive GUI crashes, service restarts and reboot.
3. Never silently downgrade transport security.
4. Treat imported proxy profiles and subscription URLs as untrusted input.
5. Keep credentials out of logs and plaintext persistence.
6. Audit upstream licenses and preserve notices before integrating third-party code.

## Upstream research
- [VpnHood](https://github.com/vpnhood/VpnHood) — LGPL-2.1, modular C#/.NET engine and Windows client/service architecture. Strong first integration candidate; do a package/API spike before committing to it.
- [VpnHood Windows client guide](https://github.com/vpnhood/VpnHood/wiki/Create-a-simple-VPN-Client-for-Windows) — shows a minimal Windows client using the WinDivert adapter; requires elevated execution.
- [WireGuard for Windows](https://github.com/WireGuard/wireguard-windows) — official Windows implementation and service model; the app repository is MIT-licensed, while driver and bundled components have their own terms.
- [sing-box](https://github.com/SagerNet/sing-box) — broad proxy and tunnel protocol coverage; evaluate license and distribution obligations before bundling.
- [Mullvad VPN app](https://github.com/mullvad/mullvadvpn-app) — useful daemon/UI separation and security design reference; GPL-3.0.
- [Firezone](https://github.com/firezone/firezone) — identity-aware WireGuard access and gateway patterns for a later private-network module.

No project-wide license has been selected yet. Do not assume upstream code can be copied into this repository.
