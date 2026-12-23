# Simple Connect (v0.7.0 deep remake, plain language)

John: "you should of routed all of this through the automatic connect
button so it can be easy for people to use."

## How it works now

- **Big CONNECT button is the only path needed.**
- Saved tunnel exists → CONNECT connects automatically, then the IP
  health check shows whether the IP actually moved.
- Nothing saved → CONNECT opens a simple sheet:
  1. **Wicked server — automatic (recommended)** — no config file.
     Enter the 16-digit account number once; the service generates the
     keypair locally (private key never leaves the PC), sends only the
     public key to John's backend over HTTPS, the server registers +
     applies the peer (10s sync), the service vaults the config and
     connects. Account number is DPAPI-vaulted in-service; after that
     CONNECT is one tap. Server side: `server/deploy/update-server.sh`
     (self-registration, Caddy HTTPS via sslip.io, 10s peer-sync timer,
     owner account created once + granted pro).
  2. **Set up my home server** — WireGuard (recommended) or VpnHood.
     Consent checkbox → normal Windows UAC admin prompt (never silent
     elevation) → bundled setup script runs → Wicked auto-imports the
     peer/key in-service and auto-connects → IP check → plain router
     port-forward note. Free, no card.
  3. **Import a config file** — WireGuard/OpenVPN/AmneziaWG/proxy link
     file; connects immediately and is saved for next time.
  4. **Start Tor / WARP free** — no account; Tor browser-only, WARP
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

## v0.6.1 audit fixes
Consent prompt for VpnHood auto-connect, success only on ready/connected (polled), simple disconnect stops Tor/proxy/WARP/OpenVPN/Amnezia, UAC path quoting + tree-kill on timeout, 64K IPC frame so large OpenVPN configs save (failure shown), IP check timeout+retry, stale saved-kind cleared, corrupt vault = no tunnel, proxy kind allowlist.

## v0.7.0 deep remake
- Main flow is ONE thing: CONNECT -> Wicked server automatic. Account
  number entered once, vaulted in the service, remembered; after that
  CONNECT provisions directly with no sheet and no choices.
- Extra connections (home server, import config, Tor/WARP, proxies,
  catalogs) are extra features buried in Advanced mode (OFF default).
- Mullvad-style shell: map first (zooms to exit pin on connect, back
  out on disconnect), one big CONNECT, real server card, honest
  kill-switch status. Sample locations never appear in simple mode.
- Kill-switch opt-in (Security, OFF default, experimental) now wires
  through saved-tunnel and provisioned WireGuard connects.

## v0.6.2 crash + error surfacing

Import/connect failures show a red error banner at the TOP of the sheet
with the service's plain-word detail and Try again — never below the
fold, never silent. Electron main logs uncaught exceptions/rejections
and renderer crashes to `crash.log` and reloads instead of closing.
