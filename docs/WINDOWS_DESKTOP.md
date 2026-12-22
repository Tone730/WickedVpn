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

Packaging copies `service-publish/` to `resources/service`, `wintun/` to
`resources/wintun`, and the service install/uninstall scripts to
`resources/scripts` (electron-builder `extraResources`). Both folders currently
contain only a placeholder README: publish Wicked Core into `service-publish/`
and place the official signed `wintun.dll` in `wintun/` before a real installer
build. Until then an installed build honestly reports SERVICE UNAVAILABLE.
The app icon ships as `build/icon.ico.b64` and is decoded by
`scripts/decode-icon.cjs` during `desktop:build` / `desktop:dist`.

## Security boundary

- Renderer has no Node integration.
- Context isolation and sandboxing are enabled.
- Preload exposes only status/connect/disconnect methods.
- Main process validates profile IDs and verifies IPC calls originate from the trusted main frame and local application origin.
- Popups and navigation outside the local app origin are blocked.
- A restrictive Content Security Policy is set in the app HTML.
- Main process owns the named-pipe connection and uses the service's length-prefixed JSON protocol.

## Service provisioning prototype

After publishing the service, run an elevated PowerShell session:

```powershell
.\scripts\install-service.ps1 -ServiceExePath "C:\Program Files\Wicked VPN\Wicked.Core.exe"
```

The script sets the allowed desktop user's SID, registers automatic startup and recovery actions, and intentionally leaves the service stopped. It does not provision the VPN access key. See [IPC protocol](IPC_PROTOCOL.md).

## Current limitations

- This is a desktop shell and service-bridge foundation, not a production installer.
- Service/WinTun packaging slots exist but ship placeholders only; secure credential storage and signing remain incomplete.
- The VpnHood engine currently fails closed because persistent firewall lockdown is not implemented and verified.
- No real server catalog or live tunnel validation exists. Do not distribute this prototype as a working VPN.
