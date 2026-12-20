# WICKED VPN — Security and Engine Research

Research checked: 2026-12-20. This document records upstream behavior that affects implementation. Re-check package API documentation whenever VpnHood packages are upgraded.

## VpnHood integration

The current Windows integration follows the documented in-process Windows pattern:

- `WinTunVpnAdapter` with `AdapterName` and `Blocking`.
- `ClientOptions` with a stable per-device `ClientId`, the configured access key, and adapter name.
- `ClientSocketFactory(new SystemSocketFactory(), quicClientFactory: null)`.
- `VpnHoodClient(adapter, socketFactory, netFilter, proxyConnector, tracker, workingFolder, options)`.
- `Connect(cancellationToken)`; disposing the client ends the session.

Official references:
- [Use the VPN Engine in Your Own App](https://developer.vpnhood.com/articles/use-the-engine.html)
- [VpnHoodClient API](https://developer.vpnhood.com/api/VpnHood.Core.Client.VpnHoodClient.html)
- [ClientOptions API](https://developer.vpnhood.com/api/VpnHood.Core.Client.Abstractions.ClientOptions.html)
- [WinTunVpnAdapter API](https://developer.vpnhood.com/api/VpnHood.Net.VpnAdapters.WinTun.WinTunVpnAdapter.html)
- [Windows console sample](https://developer.vpnhood.com/samples/CoreSample.WinConsole.html)

Important operational constraints from upstream documentation:

1. WinTun requires an elevated process. The Windows service must be installed and run with the required privileges; a normal unelevated renderer must never create the adapter.
2. VpnHood's client is a one-session object. A failed connect disposes it; a new attempt must create a new client and adapter.
3. A stable ClientId identifies the device across sessions. Keep it persistent and protect its storage with an appropriate ACL.
4. A connected VpnHood session does not implement Wicked's product-level reconnect policy, account management, kill switch, or UI state management. Those remain Wicked responsibilities.
5. The WinTun adapter configures an interface, addresses, routes, DNS, MTU and metric. Its documentation notes Windows DNS/NRPT behavior and that the adapter has no per-app filter. Wicked must test DNS behavior against real Windows configurations, including NRPT and Group Policy.
6. Never ship VpnHood's public sample access key as a production server credential. Use an operator-provisioned key.

## Service credential boundary

The VpnHood engine does not read a credential from the process environment. It requests the fixed `vault:VpnHoodAccessKey` reference through `IAccessKeyProvider`, keeping credential retrieval inside the privileged service. The DPAPI-backed provider and hidden-input provisioning command are development/operator infrastructure—not a customer onboarding requirement.

**Customer setup must not require PowerShell, manually entering a VpnHood access key, or handling a raw operator credential.** The intended production flow is: the user installs Wicked and signs in/activates an account; Wicked's backend authenticates the account and issues or brokers a device-scoped, revocable credential; the desktop app transfers that credential to the privileged service over the authenticated local IPC contract; the service stores it in its protected vault and retrieves it internally for VpnHood. The backend, device enrollment, credential issuance/rotation/revocation, and secure IPC provisioning flow are not implemented yet. Do not ship a shared operator access key in the client.

The current DPAPI vault is a storage boundary only. It still requires Windows build and security validation, including ACL behavior, service identity, reparse-point and replacement races, corruption/recovery, rotation, and unauthorized access. The persistent kill-switch gate remains closed independently.

## Windows traffic enforcement

Windows Filtering Platform (WFP) is Microsoft's supported packet/network filtering platform. It exposes filtering layers and a filter engine that can permit or block traffic. It is the right low-level architecture to investigate for a persistent fail-closed policy, rather than relying on a renderer toggle or an ephemeral UI firewall rule.

References:
- [Microsoft Windows Filtering Platform](https://learn.microsoft.com/en-us/windows/win32/fwp/)
- [About Windows Filtering Platform](https://learn.microsoft.com/en-us/windows/win32/fwp/about-windows-filtering-platform)

Proposed enforcement design (not yet implemented):

- A service-owned policy manager with explicit states: Disabled, Arming, Locked, TunnelReady, Releasing, Faulted.
- Install block rules before starting or changing the tunnel. Permit only the minimum traffic required to reach the configured VPN endpoints, plus narrowly scoped local-network exceptions if the user explicitly enables them.
- Do not release the block policy until the tunnel is confirmed healthy and routing/DNS policy is applied.
- On disconnect, tunnel failure, service restart, or unexpected adapter removal, transition to Locked before attempting recovery.
- Persist policy across UI exit and reboot. The UI must not own or be able to remove enforcement.
- Record policy generation/version and reconcile actual WFP state at service startup; fail closed if reconciliation is uncertain.
- Test IPv4, IPv6, DNS, UDP, TCP, DHCP, captive portals, sleep/resume, network changes, VPN endpoint failover, service crash, and uninstall/repair.
- Avoid claiming “kill switch enabled” until the service confirms the effective OS policy. Do not confuse a WFP design proposal with a working implementation.

## Electron boundary review

Electron's official security guidance recommends context isolation, sandboxing, no Node integration in renderers, restrictive CSP, navigation/window-open restrictions, and validation of IPC senders. The desktop shell already uses context isolation, sandboxing, and a narrow preload API. This update adds explicit IPC sender/frame checks, denies popups and untrusted navigation, and adds a restrictive CSP.

References:
- [Electron security checklist](https://www.electronjs.org/docs/latest/tutorial/security/)
- [Electron context isolation](https://www.electronjs.org/docs/latest/tutorial/context-isolation/)

## Current implementation status

- VpnHood adapter code is aligned with the documented constructor/connect pattern, but a Windows compile and live tunnel test are still required.
- Named-pipe IPC now has a 30-second per-request deadline and explicit little-endian framing.
- Electron IPC now rejects non-main-frame or untrusted-origin calls.
- The VpnHood engine now has a hard fail-closed gate: Connect is rejected until persistent Windows kill-switch enforcement is implemented and verified. This is deliberate; do not remove the gate to make the button work.
- No WFP kill switch, production account/device credential onboarding, validated installer/service provisioning, real server catalog, or live tunnel validation is complete. A DPAPI vault prototype exists but has not passed Windows build or security validation.
- The current UI must continue to present engine/protection limitations honestly.


## DPAPI credential vault implementation (December 2026)

The service now registers `DpapiAccessKeyProvider` for the fixed reference
`vault:VpnHoodAccessKey`. It stores the encrypted blob at
`%ProgramData%\\WickedVPN\\Secrets\\vpnhood-access-key.dpapi` using
Windows DPAPI `LocalMachine` scope and applies protected DACLs granting full
control only to LocalSystem and the local Administrators group. The provider
checks encrypted and decrypted size bounds, uses strict UTF-8 decoding, rejects
control characters, and clears byte buffers after use. Provisioning is exposed
as an elevated executable mode with hidden console input, not as a command-line
secret or environment variable. Writes use a temporary file and replacement.

This is an implementation milestone, not a verified security claim. It still
requires a Windows build and tests for ACL behavior, service account identity,
reparse-point and replacement races, corrupt/missing files, DPAPI failures,
rotation, and unauthorized access. The service installer currently creates
new services with the default LocalSystem identity; any future custom service
identity must be explicitly granted access through a reviewed provisioning
policy. The VPN engine's persistent WFP enforcement gate remains hard-coded
closed, so credential provisioning does not permit a VPN connection.
