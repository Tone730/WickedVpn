# Windows Filtering Platform kill-switch implementation

## Status

**Not implemented. Not enabled.** The service currently blocks VPN connection attempts because no persistent WFP policy has been installed and verified. This document is the engineering contract for that implementation; it is not evidence that protection exists.

Do not flip `KillSwitchEnforcementAvailable` to `true` until every release gate below passes on supported Windows 10 and Windows 11 builds.

## Security invariants

1. The policy is owned by the elevated Wicked Core Windows service, never by the renderer or desktop process.
2. The default state is deny. A service crash, UI exit, adapter removal, suspend/resume, network transition, or reboot must not create a direct-to-Internet fallback path.
3. IPv4 and IPv6 are covered. If either family cannot be protected, connection establishment fails and the UI reports protection unavailable.
4. Only explicitly authorized traffic is allowed while locked down:
   - loopback needed for local IPC;
   - the tunnel transport to the currently authenticated gateway endpoint, on the required protocol and port, through the physical interface;
   - traffic bound to the verified Wicked tunnel interface after the tunnel is established;
   - narrowly scoped bootstrap traffic required to resolve or reach the gateway, without opening general DNS or general Internet access.
5. No broad allow rule may outrank or bypass the lockdown filters. Rule precedence and sublayer weights must be tested, not assumed.
6. A successful VPN library connect call is not sufficient. The service must verify the WFP policy, adapter identity, route state, DNS state, and both address families before reporting Connected/Protected.
7. Policy removal is permitted only after an explicit user disconnect and only when the product's selected kill-switch mode permits it. A persistent always-on mode must remain locked down across service stop/start.

## Native WFP design

Use the Windows Filtering Platform management API in `fwpuclnt.dll` from the service. Keep native interop isolated behind a small service-owned policy component; do not scatter P/Invoke calls through the VPN engine.

- Open the filtering engine with service identity and explicit error handling.
- Create a stable Wicked provider and sublayer GUID. Persist provider/sublayer/filter objects using the WFP persistent object flags so BFE/service restart does not silently remove lockdown.
- Use a single transaction for policy replacement: begin transaction, add/update required filters, verify the resulting objects, commit; abort on any error.
- Install block filters at the appropriate ALE connect and outbound transport layers for IPv4 and IPv6. Select layers and conditions based on measured traffic behavior and supported Windows versions; do not copy layer GUIDs or structure layouts without validating them against the Windows SDK.
- Add narrowly scoped permit filters for the authenticated gateway transport and verified tunnel-interface traffic. Conditions must bind to the correct address family, protocol, remote endpoint, port and interface/LUID as appropriate.
- Use explicit provider context and filter identifiers so startup reconciliation can distinguish Wicked-owned objects from unrelated firewall policy.
- Never delete filters owned by Windows, endpoint security products, or other VPNs.
- Treat Base Filtering Engine unavailable, access denied, transaction failure, malformed endpoint, unknown adapter identity, and partial IPv4/IPv6 installation as hard failures.

### Why this is not implemented with a shell command

A collection of `netsh` commands is not a safe substitute for a transactional WFP policy manager. It is difficult to guarantee ownership, atomic replacement, correct filter precedence, narrow tunnel exceptions, and deterministic recovery. The production implementation must use the WFP API and validate actual packet behavior.

## Startup and crash recovery

1. At service startup, open BFE and enumerate only objects under Wicked's provider GUID.
2. If the configured policy mode requires lockdown, verify that persistent block filters already exist before starting the VPN engine or accepting connect requests.
3. Reconcile stale Wicked-owned filters transactionally. Never remove the last known-good block set before its replacement is committed.
4. If the service previously crashed, retain lockdown and reconstruct the desired state from minimal local policy state. Do not persist browsing history, DNS queries, destination history, or per-user connection timelines.
5. On a new network, gateway change, adapter recreation, DHCP change, sleep/resume, or address-family change, keep the block policy active while updating only the narrowly scoped tunnel exceptions.
6. On shutdown, do not remove persistent lockdown as a side effect of service termination.
7. Provide an explicit recovery/uninstall operation that verifies the caller is elevated and removes only Wicked-owned WFP objects. Log policy identifiers and result codes, never traffic destinations or user activity.

## Routing and DNS requirements

- Route all IPv4 and IPv6 default traffic through the verified tunnel interface before declaring protection active.
- Prevent IPv6 fallback when the tunnel cannot carry IPv6. Either tunnel IPv6 or block it; never silently allow physical-interface IPv6.
- Apply DNS policy so system resolver traffic cannot escape over the physical adapter. Test UDP/TCP DNS and Windows resolver behavior; account for encrypted DNS and application-specific resolvers.
- Keep only the authenticated tunnel endpoint reachable on the physical interface while locked down.
- Re-check routes, DNS configuration and WFP filters after network changes and resume.
- A route or DNS check is diagnostic only; WFP enforcement is the actual fail-closed boundary.

## Required automated and manual tests

| Scenario | Required result |
| --- | --- |
| Fresh install, no policy | Connect denied; no Protected state |
| Lockdown transaction fails halfway | Transaction aborts; prior block policy remains |
| Service process is killed | Persistent block filters remain active |
| Service restarts | Lockdown verified before IPC accepts connect |
| Windows reboot | Persistent policy restored/verified before tunnel traffic is allowed |
| Desktop UI exits | Service policy remains active |
| Tunnel process/adapter disappears | All non-exempt traffic remains blocked |
| Gateway endpoint changes | Old exception removed only after new exception is committed |
| IPv4-only network | IPv4 protected; IPv6 cannot leak |
| IPv6-capable network | IPv4 and IPv6 both tunnel or unsupported family is blocked |
| DNS over UDP/TCP | No physical-interface DNS escape |
| DoH/DoT and hard-coded IP | No direct physical-interface path |
| DHCP renew/network switch | No temporary direct route |
| Sleep/resume | Lockdown remains; routes and exceptions are reconciled |
| BFE unavailable/access denied | Fail closed and report protection unavailable |
| Uninstall | Only Wicked-owned filters removed after explicit elevated action |

Tests must capture traffic on the physical interface and verify that no non-exempt packet reaches arbitrary destinations while disconnected, connecting, faulted, or after simulated service failure. Include both IPv4 and IPv6, DNS, TCP and UDP. A mocked WFP layer is useful for unit tests but does not replace Windows integration tests.

## Protection-state contract

The service may report **Protected** only when all of the following are true at the same time:

- persistent WFP lockdown filters are installed and read back successfully;
- all expected IPv4 and IPv6 block/permit filters are present with the expected ownership and conditions;
- the VPN tunnel is authenticated and established;
- default routes and DNS behavior meet the selected policy;
- the physical interface has no unapproved egress exception;
- a health check confirms the policy remains active.

Any failed or unknown check transitions to a non-protected state. Do not convert unknown into success.

## Delivery sequence

1. Implement and unit-test native WFP interop and object ownership.
2. Implement transactional persistent block policy and startup reconciliation.
3. Implement gateway and tunnel-interface exceptions.
4. Integrate policy transitions with connect, disconnect, fault and service lifecycle.
5. Implement route/DNS/IPv6 enforcement and network-change reconciliation.
6. Add Windows integration tests with packet capture and failure injection.
7. Enable the connection gate only after all release gates pass.
