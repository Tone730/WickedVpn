# WICKED VPN roadmap

Product rule: **Simple by default. Advanced when requested.** Ship fewer features, but make every shipped feature reliable and understandable.

## 1. Friendly first connection
- [x] Desktop shell and visual foundation
- [x] Simple / Advanced mode entry point
- [ ] Replace sample directory with a real, provisioned server catalog
- [ ] Automatic server selection based on measured health and latency
- [ ] One-click connect / disconnect with clear service-backed status
- [ ] First-run setup and plain-language diagnostics

## 2. Reliable Windows core
- [x] Windows service host and local named-pipe bridge
- [x] First VpnHood / WinTun adapter scaffold
- [ ] Verify and compile the adapter against pinned package versions
- [ ] Service lifecycle, cancellation and cleanup tests
- [x] DPAPI-backed machine credential-vault prototype (implementation only; Windows validation pending)
- [ ] Harden and validate vault ACLs, atomic writes, reparse-point defenses and supported Windows behavior
- [ ] Implement production device-credential rotation and authenticated IPC provisioning
- [ ] Installer provisions service, driver and permissions safely

## 3. Real protection
- [ ] Service-owned persistent Windows Filtering Platform kill switch
- [ ] Fail-closed policy survives UI exit, service crash and reboot
- [ ] DNS and IPv6 leak prevention
- [ ] Network-change recovery and safe reconnect
- [ ] Evidence-backed protection status and diagnostics

## 4. Advanced mode
- [ ] Proxy runtime and secure profile import
- [ ] Split tunneling and routing controls
- [ ] DNS resolver controls and diagnostics
- [ ] Local, non-identifying diagnostics and aggregate performance metrics only; never retain user activity, destination history or per-user connection timelines
- [ ] Additional engines only after clear user need, licensing review and automated tests

## 5. Privacy-first accounts and no-activity-logs
- [ ] Anonymous random account-number creation with no required personal details
- [ ] Separate authentication secret and user-held recovery code
- [ ] Device-scoped revocable credentials and secure local IPC provisioning
- [ ] Separate account entitlement, payment references, and VPN session infrastructure
- [ ] No retained browsing, DNS, destination, source-IP/account correlation, or per-user connection history
- [ ] Privacy-safe logs, aggregate metrics, scrubbed opt-in diagnostics, and tested retention/deletion
- [ ] No advertising trackers, session replay, or third-party behavioral analytics
- [ ] Publish accurate privacy policy, subprocessors, retention periods, and independent audit findings

See [Privacy and account model](PRIVACY_AND_ACCOUNT_MODEL.md) and [Privacy verification gates](PRIVACY_VERIFICATION_GATES.md).

## 6. Release quality
- [ ] Automated UI, IPC and service tests
- [ ] Windows 10/11 compatibility matrix
- [ ] Signed installer and signed update pipeline
- [ ] Accessibility, keyboard navigation and responsive layouts
- [ ] Independent security and leak testing

## Release gate
Never claim a VPN connection, kill switch, DNS protection or privacy protection unless the privileged service confirms the state and the behavior has passed repeatable Windows tests.
