# Wicked VPN architecture

## Boundary model
The desktop renderer is a presentation layer. It requests actions and displays state; it does not own security enforcement.

- Desktop UI: onboarding, connection controls, server browser, proxy profiles, settings and diagnostics.
- Wicked Core Service: lifecycle, privilege boundary, firewall policy, DNS policy, routing, adapter supervision and recovery.
- VPN adapters: protocol-specific implementations behind a stable interface.
- Proxy adapters: isolated outbound transports and profile validation.
- Control plane: account/device identity, gateway inventory, signed configuration and update metadata.

## Connection state contract
The UI must distinguish disconnected, preparing, connecting, connected, reconnecting, disconnecting and error. Connected is valid only after the service confirms the tunnel and applied policy. Protected additionally requires verified firewall and DNS policy status.

## Security requirements
1. The service owns kill-switch and firewall policy. Renderer exit must not disable an active lock.
2. Establish a fail-closed transition before routing sensitive traffic through a tunnel.
3. Validate and bound all IPC messages; authenticate the local client.
4. Store secrets using Windows DPAPI or equivalent OS-backed credential storage.
5. Treat server lists, proxy subscriptions and imported profiles as untrusted.
6. Sign updates and configuration bundles.
7. Retain only minimum diagnostics with explicit retention controls.

## Integration strategy
Evaluate adapters rather than copying entire upstream applications. Review licenses, transitive dependencies, build process, update cadence and threat model before inclusion. Candidate evaluations include VpnHood, WireGuard, sing-box, OpenVPN, Xray and AmneziaWG. None is considered integrated until reproducible builds, lifecycle tests, routing tests, leak tests and license review pass.

## Windows direction
A Tauri shell is a candidate for packaging. A separately installed Windows service should own privileged networking. IPC, service installer, Windows Filtering Platform policy and tunnel-driver strategy require a dedicated engineering spike.

## Current limitation
The React shell does not create a tunnel, change routes, configure DNS, block traffic, authenticate users or connect to a gateway. The interface must not claim otherwise.