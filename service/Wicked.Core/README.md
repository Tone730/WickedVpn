# Wicked Core Service

Windows Service host and first VpnHood engine adapter for Wicked VPN.

## Runtime
- Target framework: `.NET 11 (net11.0-windows)`
- Engine: VpnHood Core Client + WinTun adapter, pinned together at `9.1.905`
- Service name: `Wicked Core`

## Configure a test server
Provision a VpnHood server and its own access key. Do not use the upstream sample/test access key in a production build.

Set the environment variable `WICKED_VPNHOOD_ACCESS_KEY` in the Windows service environment before starting the service. The adapter accepts only the reference string `environment:WICKED_VPNHOOD_ACCESS_KEY`; the raw access key is never included in the UI contract or logged by this adapter.

The service must run with the elevated permissions required by the WinTun adapter. The adapter creates a persistent device ID under `%ProgramData%\WickedVPN\client-id` and engine working data under `%ProgramData%\WickedVPN\VpnHood`. Protect these paths with restrictive Windows ACLs as part of installer/service hardening.

## Current implementation
- Typed connection lifecycle contracts and `IVpnEngine` boundary.
- VpnHood adapter using `VpnHoodClient`, `WinTunVpnAdapter`, and the documented Windows client flow.
- Stable per-install client ID.
- Access key is read from a service environment variable; no sample access key is embedded.
- Safe unconfigured adapter remains available as a development fallback.
- Service host registers VpnHood adapter.

## Not production-ready yet
This is an engine integration milestone, not a finished VPN product. The UI has no authenticated IPC connection to this service yet, so the UI Connect button remains disabled. No persistent Windows Filtering Platform kill switch, DNS/IPv6 leak enforcement, signed installer, or recovery supervisor has been implemented. A successful VpnHood tunnel alone is not proof of leak-free protection.

## Build
Requires the .NET 11 SDK on Windows:

```powershell
dotnet restore service/Wicked.Core/Wicked.Core.csproj
dotnet build service/Wicked.Core/Wicked.Core.csproj --no-restore
```

## Required verification
- Verify WinTun driver deployment and elevation on a clean Windows 10/11 VM.
- Use an operator-owned VpnHood server and test access key.
- Verify routes, DNS, IPv6, MTU and disconnect cleanup.
- Add firewall lockdown before allowing a production connection.
- Test service crash, UI crash, reboot and network handoff.
- Inspect package licenses and include LGPL-2.1 notices/source-offer obligations where applicable.
