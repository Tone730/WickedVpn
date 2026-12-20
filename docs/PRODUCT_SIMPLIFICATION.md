# Product simplification decisions

## Product promise

WICKED VPN should be understandable to someone who has never configured a VPN, while still leaving room for expert control. The product is **Simple by default, Advanced when requested**.

## What changes

### Simple mode
The first screen focuses on only three decisions:
1. Connect or disconnect.
2. Choose a location, or use automatic selection when a real server catalog exists.
3. Understand whether the service reports the tunnel and security policy as active.

Avoid protocol names, proxy jargon, routing tables, raw latency/load numbers and implementation details in the default flow. Use plain language and concise explanations.

### Advanced mode
Expose proxy profiles, protocol options, routing, DNS, diagnostics and detailed telemetry only when those capabilities are genuinely implemented. Do not show an option as operational merely because a control can be drawn.

## Privacy-first sign-in

- Use random anonymous account numbers, inspired by Mullvad; do not require names, email addresses, phone numbers, or social logins.
- Keep account entitlement separate from VPN session infrastructure and payment references.
- Do not collect or retain browsing history, DNS queries, traffic contents, per-user connection history, or source-IP-to-account mappings.
- No advertising trackers, session replay, or third-party analytics. Optional diagnostics must be explicit opt-in and scrubbed.
- Never promise absolute untraceability: active network infrastructure necessarily handles connection metadata. Minimize transient processing, avoid persistent activity records, and disclose unavoidable payment/provider exceptions.
- Treat this as a launch requirement, not a currently implemented feature. See [Privacy and account model](PRIVACY_AND_ACCOUNT_MODEL.md).

## Architecture decisions

- **One engine first:** VpnHood/WinTun is the initial Windows tunnel target. Additional engines are deferred until the first tunnel, installer, firewall policy, DNS behavior and recovery paths are proven.
- **One privileged service:** Wicked Core owns tunnel lifecycle, firewall enforcement, routing and credential access. The renderer never manages drivers or firewall rules.
- **One small IPC surface:** status, connect, disconnect and later a small number of typed settings/diagnostic operations. No arbitrary command execution.
- **No mandatory manual setup:** users should not need to install a separate proxy runtime, configure a local port, paste a server key or understand service internals for the normal VPN experience.
- **Advanced does not mean unsafe:** every advanced setting must validate input, explain its effect, and have a safe default.

## Remove complexity from the first release

Deferred until the core VPN is stable:
- Multiple interchangeable VPN engines.
- Large protocol menus and arbitrary fallback chains.
- Multi-hop, Tor and decentralized routing.
- User-managed server hosting and private network control plane.
- Per-app/per-domain routing UI.
- Proxy subscriptions and bulk profile management.

These remain possible future capabilities, not prerequisites for ordinary use.

## Current interface behavior

The UI defaults to Simple mode. Advanced mode reveals proxy management and detailed dashboard panels. Sample locations remain visibly marked as sample data. The connection button remains disabled while the service-side kill-switch gate is closed.

## Definition of user-friendly

- A first-time user can understand the main screen without a manual.
- Every status has a plain-language meaning.
- No fake latency, server load, speed or protection claims.
- Errors say what happened and what the user can safely do next.
- Optional complexity stays out of the way until requested.
