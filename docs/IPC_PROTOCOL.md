# Wicked Core IPC v1

The Windows service exposes a local named pipe named `WickedVpn.Control.v1`.

## Security boundary
- The pipe is created with an explicit protected Windows DACL.
- Only the SID in `WICKED_ALLOWED_CLIENT_SID` and LocalSystem receive access.
- The service refuses to start the IPC endpoint when the SID is absent or invalid.
- The installer must set this variable to the intended interactive Windows user's SID. Do not set it to Everyone, Authenticated Users, or a broad group.
- The service should run as LocalSystem or another dedicated service identity with only the privileges required by WinTun.
- This is local machine IPC, not a network listener.

## Wire format
Each request and response is one message:
1. Four-byte signed 32-bit little-endian payload length.
2. UTF-8 JSON payload, maximum 16 KiB.

JSON uses web defaults (camelCase property names).

Request examples:

```json
{"command":"status"}
```

```json
{"command":"connect","profileId":"profile-001","accessKeyReference":"environment:WICKED_VPNHOOD_ACCESS_KEY"}
```

```json
{"command":"disconnect"}
```

Response shape:

```json
{
  "success": true,
  "command": "status",
  "status": {
    "phase": "Connected",
    "profileId": "profile-001",
    "updatedAt": "2026-12-20T20:00:00Z",
    "safeErrorCode": null
  },
  "errorCode": null
}
```

Supported commands: `status`, `connect`, `disconnect`.

## Client integration status
The service endpoint and protocol are implemented. The current Vite UI runs in a browser context and cannot directly open Windows named pipes. A Windows desktop host/bridge (Tauri or Electron with a narrow native IPC module) is still required before the UI can use this endpoint. Do not expose a general-purpose pipe proxy to renderer JavaScript; validate commands and schemas in the privileged host.

## Next hardening gates
- Installer provisions the intended user SID and service environment securely.
- Add request timeouts, cancellation and per-client rate limiting.
- Add integration tests for ACL denial and malformed/oversized frames.
- Add authenticated desktop-host bridge and renderer-origin restrictions.
- Add a persistent firewall kill switch before exposing Connect in the UI.
