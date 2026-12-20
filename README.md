# WICKED VPN

A privacy-first Windows desktop VPN and networking client, built around a React interface and a separately enforced Windows service.

**Current status:** active early development. The repository contains a multi-page desktop UI, local proxy-profile organizer, illustrative server directory, preferences, brand assets, an Electron desktop shell, a Windows Service host, and a first VpnHood/WinTun engine adapter. It is **not yet a production VPN**: persistent firewall enforcement, secure credential storage, service installation validation, and live tunnel tests remain incomplete. The engine currently fails closed and rejects connection attempts until kill-switch enforcement is implemented and verified.

## Run the UI

Windows desktop shell (Electron):

```powershell
npm install
npm run desktop:dev
```

Build the UI:

```powershell
npm run build
```

Build the Windows installer on Windows:

```powershell
npm run desktop:dist
```

See [Windows desktop host](docs/WINDOWS_DESKTOP.md) for the desktop bridge and limitations.

Requirements: Node.js 20.19+ or 22.12+, npm.

## Current modules

- Overview dashboard with explicit engine and connection state.
- Locations directory with search and region filters. Listed locations are sample data, not live endpoints.
- Proxy Manager with local profile metadata. No proxy traffic is routed yet; credential storage and subscriptions are not implemented.
- Security center documenting protections that must be enforced by the privileged service.
- Local UI preferences. OS startup integration and secure durable settings are not connected.
- Electron host with a narrow preload API and Windows named-pipe bridge.
- Windows service host and first VpnHood/WinTun adapter, gated from connecting until the security enforcement milestone is complete.

## Architecture

- Renderer: React + TypeScript; UI state is never proof of network protection.
- Desktop host: Electron main process owns the local named-pipe connection. Renderer receives only a narrow status/connect/disconnect bridge.
- Windows service: privileged tunnel host and future owner of persistent traffic enforcement.
- Engine adapter: VpnHood is the first Windows feasibility target. WireGuard and sing-box remain separate candidates, not silently interchangeable implementations.
- IPC: local named pipe with an explicit SID DACL, strict message size, request deadline and service-side validation.
- Secrets: target Windows Credential Manager or DPAPI-backed storage. The current environment-variable access-key prototype is not a production credential vault.

## Windows service provisioning prototype

After publishing the service for Windows, an elevated PowerShell session can register it and restrict the named pipe to the current Windows user:

```powershell
.\scripts\install-service.ps1 -ServiceExePath "C:\Program Files\Wicked VPN\Wicked.Core.exe"
```

To select a different interactive user, pass that user's SID explicitly with `-AllowedClientSid`. The script sets only the non-secret `WICKED_ALLOWED_CLIENT_SID` machine environment variable, configures automatic startup and service recovery, and intentionally does not start the service or write a VPN access key.

Remove the service registration with:

```powershell
.\scripts\uninstall-service.ps1
```

These scripts are provisioning scaffolds, not a signed production installer. They do not install or verify WinTun, provision a secure VPN credential, configure a kill switch, or validate the service binary. Review and test them on a disposable Windows VM before use.

## Current engine integration

- VpnHood Core Client and WinTun adapter are pinned together at 9.1.905 and target .NET 11.
- The current adapter reads a prototype access key from `WICKED_VPNHOOD_ACCESS_KEY`; do not put production credentials in a broadly readable machine environment variable.
- The engine currently rejects connection attempts because persistent Windows kill-switch enforcement is not yet implemented and verified.
- Tunnel integration alone is not a substitute for persistent firewall enforcement or DNS/IPv6 leak testing.

## Engineering rules

1. Never show “protected” unless the service confirms both an active tunnel and effective traffic enforcement.
2. Kill-switch policy must survive GUI crashes, service restarts and reboot.
3. Never silently downgrade transport security.
4. Treat imported proxy profiles and subscription URLs as untrusted input.
5. Keep credentials out of logs and plaintext persistence.
6. Audit upstream licenses and preserve notices before integrating third-party code.

## Upstream research

- [VpnHood](https://github.com/vpnhood/VpnHood) — modular .NET VPN engine and Windows client/service architecture. See [engine documentation](https://developer.vpnhood.com/articles/use-the-engine.html).
- [WireGuard for Windows](https://github.com/WireGuard/wireguard-windows) — reference for a Windows tunnel service and driver lifecycle.
- [sing-box](https://github.com/SagerNet/sing-box) — broad proxy and tunnel protocol coverage; review license and distribution obligations before bundling.
- [Mullvad VPN app](https://github.com/mullvad/mullvadvpn-app) — useful daemon/UI separation and security design reference.
- [Firezone](https://github.com/firezone/firezone) — identity-aware WireGuard access and gateway patterns for a later private-network module.
- [Windows Filtering Platform](https://learn.microsoft.com/en-us/windows/win32/fwp/) — Microsoft packet filtering platform being evaluated for persistent fail-closed enforcement.

See [Security and engine research](docs/SECURITY_AND_ENGINE_RESEARCH.md) for implementation notes and validation gates.

No project-wide license has been selected yet. Do not assume upstream code can be copied into this repository.
