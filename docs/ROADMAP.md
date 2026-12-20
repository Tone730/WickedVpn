# Wicked VPN roadmap

## Milestone 0 — Desktop foundation
- [x] React + TypeScript UI shell
- [x] Visual system and navigation surfaces
- [x] Security and engine boundary documentation
- [ ] Automated lint, test and build workflows
- [ ] Packaging and signed release pipeline

## Milestone 1 — Service and state contract
- [ ] Validate Windows desktop packaging approach
- [ ] Define authenticated local IPC protocol
- [ ] Implement service lifecycle and health reporting
- [ ] Add typed connection-state events
- [ ] Add secure credential storage

## Milestone 2 — First real tunnel
- [ ] Select first engine after licensing and feasibility review
- [ ] Implement connect/disconnect and deterministic cleanup
- [ ] Add gateway configuration and signed profile format
- [ ] Verify DNS, IPv4, IPv6 and route behavior
- [ ] Add reconnect and network-change tests

## Milestone 3 — Security enforcement
- [ ] Service-owned kill switch using Windows networking controls
- [ ] Verify fail-closed behavior across crash, reboot and sleep/wake
- [ ] Add DNS policy and leak diagnostics
- [ ] Display evidence-backed security state

## Milestone 4 — Power-user networking
- [ ] Server browser, favorites and latency health
- [ ] Proxy profile manager and import validation
- [ ] Per-app and destination routing
- [ ] Protocol selection and safe fallback policy
- [ ] Performance and diagnostics center

## Milestone 5 — Private network
- [ ] Device identity and enrollment
- [ ] Private gateways and device-to-device connectivity
- [ ] Policy-based access and audit events
- [ ] Optional self-hosted control plane

## Release gate
No release may claim VPN protection, active kill switch or DNS leak protection until implemented, independently testable and verified on supported Windows versions.