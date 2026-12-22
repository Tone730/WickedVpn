# Simple Connect (v0.6.0, plain language)

John: "you should of routed all of this through the automatic connect
button so it can be easy for people to use."

## How it works now

- **Big CONNECT button is the only path needed.**
- Saved tunnel exists → CONNECT connects automatically, then the IP
  health check shows whether the IP actually moved.
- Nothing saved → CONNECT opens a simple **3-choice sheet**:
  1. **Set up my home server** — WireGuard (recommended) or VpnHood.
     Consent checkbox → normal Windows UAC admin prompt (never silent
     elevation) → bundled setup script runs → Wicked auto-imports the
     peer/key in-service and auto-connects → IP check → plain router
     port-forward note. Free, no card.
  2. **Import a config file** — WireGuard/OpenVPN/AmneziaWG/proxy link
     file; connects immediately and is saved for next time.
  3. **Start Tor / WARP free** — no account; Tor browser-only, WARP
     needs the official Cloudflare app. Neither is full-device.
- **Simple mode is ON by default** for new users: only Overview +
  Settings in the nav, advanced panels/catalogs hidden until the user
  flips Advanced mode. Choice is remembered.
- Plain words EN/ES, progress steps, plain errors with **Try again**.

## Secrets

Saved tunnel (kind + config) lives only in the service DPAPI vault
(`SimpleTunnelVault`, SYSTEM/Administrators DACL). The UI only learns
the kind. Home peer config and the VpnHood key are read in-service from
fixed ProgramData paths; the VpnHood key file is deleted after
provisioning. No secrets in browser storage, never logged/echoed.

## Honest limits

- Home server on the **same PC**: handshake proves the tunnel, exit IP
  stays the home IP. Phones/away devices see the IP move to home.
- Router port-forward (UDP 51820 / 443 TCP+UDP) is still a manual
  1-minute step for outside access; CGNAT breaks home hosting.
- No proven kill switch yet — consent says so plainly.
- Not proven on John's PC until: install → CONNECT → pick home/import
  → approve UAC → Connected → IP pin moves (import/away device).
  Keep Mullvad until then.

## v0.6.0 audit fixes
Consent prompt for VpnHood auto-connect, success only on ready/connected (polled), simple disconnect stops Tor/proxy/WARP/OpenVPN/Amnezia, UAC path quoting + tree-kill on timeout, 64K IPC frame so large OpenVPN configs save (failure shown), IP check timeout+retry, stale saved-kind cleared, corrupt vault = no tunnel, proxy kind allowlist.
