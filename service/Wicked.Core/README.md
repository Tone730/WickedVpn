# Wicked Core Service

Initial Windows Service host and engine boundary for Wicked VPN.

## Current behavior
- Runs as a Windows Service named `Wicked Core` when installed by an administrator.
- Defines typed connection lifecycle contracts and an `IVpnEngine` adapter boundary.
- Registers a safe unconfigured engine by default. A connect attempt is rejected with `ENGINE_NOT_CONFIGURED`.
- Does not create routes, install drivers, modify firewall rules, configure DNS, or claim to protect traffic.

## Build
Requires the .NET 10 SDK and Windows targeting support.

```powershell
dotnet restore
dotnet build
```

## Next integration gate
1. Add an ACL-protected named-pipe IPC protocol with bounded message sizes and strict request validation.
2. Implement a pinned VpnHood adapter behind `IVpnEngine`; keep secrets in Windows Credential Manager / DPAPI.
3. Add a persistent Windows Filtering Platform firewall lockdown policy before enabling tunnel traffic.
4. Test DNS, IPv6, route cleanup, GUI crash, service restart, reboot and network handoff.
5. Enable the Connect button only after the service reports verified tunnel and firewall state.
