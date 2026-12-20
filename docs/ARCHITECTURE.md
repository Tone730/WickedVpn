# Wicked VPN architecture and integration notes

## Trust boundary
The React renderer is untrusted presentation code. It may request actions and render state, but it cannot enforce network policy or assert that traffic is protected. The service is authoritative.

## Proposed Windows process model
1. Wicked UI (unprivileged): React desktop renderer and typed client.
2. Wicked Core Service (privileged): Windows Service responsible for tunnel lifecycle, route/firewall policy, DNS configuration, recovery and diagnostics.
3. Engine adapter: VpnHood first feasibility spike; evaluate WireGuardNT and sing-box independently.
4. Control plane: signed server catalog and account/config delivery, designed separately from the data plane.

## First engine spike: VpnHood
- Clone upstream with submodules and inspect the Windows client host and service projects.
- Pin an exact NuGet version and record transitive licenses.
- Build a throwaway Windows console proof using the documented adapter/client flow.
- Replace sample/test access keys with an operator-controlled server and test profile.
- Measure connect/disconnect, route cleanup, DNS behavior, IPv4/IPv6 behavior and recovery.
- Do not expose Connect in the production UI until lifecycle and fail-closed behavior are tested.
- Evaluate the required elevated permissions and WinDivert/WinTun driver deployment model.

## IPC contract (proposed)
- GetStatus -> state, selected profile, engine version, last error (never secrets).
- Connect(profileId) -> accepted/rejected plus operation id.
- Disconnect() -> operation id.
- SetLockdown(enabled) -> service-confirmed firewall policy result.
- SubscribeStatus -> signed/validated local status events.
Every request must be validated by the service. Use an ACL-protected named pipe or another authenticated local IPC mechanism. Do not expose an unauthenticated localhost HTTP control endpoint.

## Proxy subsystem
Represent profiles as typed configuration objects with protocol-specific validation. Store credentials separately using DPAPI/Credential Manager. Imports are untrusted: limit size, reject unsafe schemes, redact secrets in diagnostics, and never install custom root CAs automatically. DNS routing and proxy routing must be explicit.

## Security acceptance gates
- Renderer crash while connected does not disable firewall policy.
- Service restart and machine reboot preserve configured lockdown semantics.
- DNS and IPv6 leak tests pass on supported network conditions.
- Route and firewall cleanup is deterministic.
- No credentials appear in logs, crash dumps or telemetry.
- Signed installer and signed update manifests are verified before installation.

## Upstream references
- VpnHood: https://github.com/vpnhood/VpnHood
- Windows client guide: https://github.com/vpnhood/VpnHood/wiki/Create-a-simple-VPN-Client-for-Windows
- VpnHood developer architecture: https://developer.vpnhood.com/
- WireGuard for Windows: https://github.com/WireGuard/wireguard-windows
- sing-box: https://github.com/SagerNet/sing-box
- Mullvad architecture reference: https://github.com/mullvad/mullvadvpn-app/blob/main/docs/architecture.md
