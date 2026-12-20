# Wicked Core Service (scaffold)

This is the initial Windows Service host boundary for Wicked VPN. It intentionally does not create routes, install drivers, modify firewall rules, configure DNS, or claim to protect traffic.

## Build
Requires the .NET 10 SDK and Windows targeting support.

```powershell
dotnet restore
dotnet build
```

## Current behavior
- Runs as a Windows Service named `Wicked Core` when installed by an administrator.
- Emits a startup log explicitly stating that no VPN engine is configured.
- Does not expose an IPC endpoint or perform privileged network changes yet.

## Next implementation gate
Add an ACL-protected named-pipe contract, then integrate a pinned VpnHood client package behind an engine adapter. Implement fail-closed firewall behavior and automated leak/recovery tests before enabling UI connect controls.
