# Wicked Core Service

Windows Service host and first VpnHood engine adapter for Wicked VPN.

## Runtime

- Target framework: `.NET 11 (net11.0-windows)`
- Engine: VpnHood Core Client + WinTun adapter, pinned together at `9.1.905`
- Service name: `Wicked Core`

## Operator-only test credential provisioning

The current adapter reads its access key from the service-owned DPAPI vault. It does **not** read `WICKED_VPNHOOD_ACCESS_KEY` or accept an `environment:` credential reference.

For internal development only, provision an operator-owned VpnHood access key from an elevated PowerShell session. First locate the built executable; for example, from the repository root after a successful build:

```powershell
dotnet build .\service\Wicked.Core\Wicked.Core.csproj
$exe = Resolve-Path .\service\Wicked.Core\bin\Debug\net11.0-windows\Wicked.Core.exe
& $exe --provision-access-key
```

The command prompts for the key without echoing it and stores it at:

```text
%ProgramData%\WickedVPN\Secrets\vpnhood-access-key.dpapi
```

The credential is protected with Windows DPAPI LocalMachine scope and a restrictive SYSTEM/Administrators DACL. Do not put the key in command-line arguments, environment variables, chat, source control, logs, or screenshots. Do not use an upstream sample/test key for production.

This is an operator bootstrap only. It is not customer onboarding, and users must never be asked to provision server credentials manually.

## Service identity and IPC

The service must run with the elevated permissions required by the WinTun adapter. Before the IPC endpoint starts, set `WICKED_ALLOWED_CLIENT_SID` to the SID of the intended interactive Windows user. The named pipe is `WickedVpn.Control.v1` and its DACL is restricted to that configured SID and LocalSystem. See [the IPC protocol contract](../../docs/IPC_PROTOCOL.md).

## Current implementation

- Typed connection lifecycle contracts and an `IVpnEngine` boundary.
- Named-pipe IPC endpoint with a protected Windows DACL, bounded length-prefixed JSON frames, and status/connect/disconnect requests.
- VpnHood adapter using `VpnHoodClient`, `WinTunVpnAdapter`, and the documented Windows client flow.
- Stable per-install client ID under `%ProgramData%\WickedVPN\client-id`.
- Service-owned DPAPI credential vault with SYSTEM/Administrators ACLs; reads verify the protected DACL and fail closed on unexpected principals or inheritance instead of silently rewriting permissions.
- Elevated hidden-input operator provisioning mode.
- Service host registers the VpnHood adapter.
- WFP kill-switch implementation (`Engine/WfpKillSwitch.cs`): persistent provider/sublayer and block-all ALE connect filters (IPv4+IPv6) via `fwpuclnt.dll` P/Invoke, with loopback/DHCP/gateway/tunnel-interface permits, transactional install, read-back status, and cleanup of only Wicked-owned objects. **Written on Linux, never compiled or run on Windows, and gated off** — install refuses to touch WFP while the gate is closed; only status read-back and explicit cleanup are ungated.
- WireGuard tunnel adapter (`Engine/WireGuardTunnelEngine.cs`): strict allowlist config validation (script hooks and non-full-tunnel configs rejected), ACL-restricted config file under `%ProgramData%\WickedVPN\WireGuard`, `wireguard.exe /installtunnelservice` from Program Files only (never PATH), plaintext deleted after install, disconnect uninstalls the `WireGuardTunnel$WickedVPN` service and removes WFP policy. IPC accepts a `connect-wireguard` config handoff, but the registered engine is still VpnHood, which rejects it with `ENGINE_NOT_READY`; switching the default engine is a deliberate future change.

## Explicit safety gate

Every engine deliberately rejects every connect request while persistent Windows Filtering Platform (WFP) kill-switch enforcement is unproven. `EngineFeatureFlags.KillSwitchEnforcementAvailable` remains `false` in source (not an environment/config setting). Do not change it until persistent IPv4 and IPv6 enforcement, startup/crash/reboot recovery, tunnel exceptions, DNS/routing behavior, inbound-traffic coverage, and Windows packet-capture failure tests pass on real Windows 10/11. The WFP and WireGuard code existing is not evidence that traffic is protected.

A successful VpnHood connect call alone would not prove that traffic is protected. The service must not report a protected state until the WFP policy, authenticated tunnel, routes, DNS, and both address families have been verified together.

## Not production-ready

- WFP kill switch and WireGuard adapter are implemented but unproven on Windows and gated off; no connect path can succeed yet. Inbound unsolicited traffic, ICMPv6 neighbor discovery, boot-time filters, DNS bootstrap, and wireguard.exe signature verification are not covered.
- No verified DNS/IPv6 leak enforcement or crash/reboot recovery.
- No authenticated desktop-to-service IPC client integrated into the UI; the UI Connect control remains disabled.
- No production server fleet, customer account backend, or customer credential enrollment.
- No signed production installer or verified WinTun deployment.
- No successful Windows build or live tunnel test is claimed by this document.

See [the WFP kill-switch implementation contract](../../docs/WINDOWS_WFP_KILL_SWITCH.md) and [the privacy and account model](../../docs/PRIVACY_AND_ACCOUNT_MODEL.md).

## Build

Requires the .NET 11 SDK on Windows:

```powershell
dotnet restore .\service\Wicked.Core\Wicked.Core.csproj
dotnet build .\service\Wicked.Core\Wicked.Core.csproj --no-restore
```

## Required verification

- Verify WinTun driver deployment and elevation on a clean Windows 10/11 VM.
- Use an operator-owned VpnHood server and test access key.
- Verify routes, DNS, IPv6, MTU, and disconnect cleanup.
- Implement and validate persistent WFP lockdown before allowing a production connection.
- Test service crash, UI crash, reboot, adapter removal, sleep/resume, and network handoff.
- Inspect package licenses and include LGPL-2.1 notices/source-offer obligations where applicable.
