# Windows Desktop Host

Wicked's React UI is hosted by Electron for Windows desktop development and packaging.

## Run
```powershell
npm install
npm run desktop:dev
```

## Build
```powershell
npm run desktop:build
```

Create a Windows installer on Windows:
```powershell
npm run desktop:dist
```

The installer output is written to `release/`.

## Security boundary
- Renderer has no Node integration.
- Context isolation and sandboxing are enabled.
- Preload exposes only status/connect/disconnect methods.
- Main process validates profile IDs and owns the named-pipe connection.
- Popups and navigation outside the local app origin are blocked.
- The bridge uses the service's length-prefixed JSON protocol and 5-second timeout.

## Current limitations
- This is the desktop shell and service bridge foundation, not a production installer.
- The Windows service must already be installed, running, and configured with `WICKED_ALLOWED_CLIENT_SID`.
- The service must have an operator-provisioned `WICKED_VPNHOOD_ACCESS_KEY`.
- Connect remains disabled in the UI until persistent firewall lockdown, secure service installation and real tunnel tests pass.
- No installer currently provisions service identity, driver, SID ACL or environment secrets. Do not distribute this prototype as a working VPN.
