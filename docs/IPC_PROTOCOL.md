# Wicked Core IPC v1

The Windows service exposes a local named pipe named `WickedVpn.Control.v1`.

## Security boundary

- The pipe is created with an explicit protected Windows DACL.
- Only the SID in `WICKED_ALLOWED_CLIENT_SID` and LocalSystem receive access.
- The service refuses to start the IPC endpoint when the SID is absent or invalid.
- The SID must identify the intended interactive Windows user. Do not set it to Everyone, Authenticated Users, or a broad group.
- The service should run as LocalSystem or another dedicated service identity with only the privileges required by WinTun.
- This is local machine IPC, not a network listener.
- The Electron main process validates that calls originate from the trusted main frame and local application origin. The renderer does not receive a general-purpose pipe API.

## Wire format

Each request and response is one message:

1. Four-byte signed 32-bit little-endian payload length.
2. UTF-8 JSON payload, maximum 16 KiB.

JSON uses web defaults (camelCase property names). Connection phase enum values are serialized as camelCase strings (for example, `disconnected`, `connecting`, `connected`, `disconnecting`, and `faulted`). The service applies a 30-second request deadline; connect/disconnect calls may be cancelled when the deadline expires.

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
    "phase": "disconnected",
    "profileId": null,
    "updatedAt": "2026-12-20T20:00:00Z",
    "safeErrorCode": null
  },
  "errorCode": null
}
```

Supported commands: `status`, `connect`, `disconnect`.

## Desktop client

Electron main process connects to the pipe. Preload exposes only three fixed methods: status, connect(profileId), and disconnect. Profile IDs are restricted to 1–80 ASCII letters, digits, dots, underscores or hyphens. The renderer cannot select a pipe name, send arbitrary JSON, or provide an access key.

## Provisioning

The prototype provisioning script `scripts/install-service.ps1` configures the allowed client SID and Windows service registration. It does not install a driver, configure a VPN credential, or start the service. See [Windows desktop host](WINDOWS_DESKTOP.md).

## Current hardening status

- Implemented: explicit SID DACL, bounded length-prefixed JSON, per-request timeout, restricted Electron preload API, sender-frame/origin checks.
- Not yet implemented: per-client rate limiting, integration tests for ACL denial and malformed frames, secure credential vault, signed production installer, and persistent firewall kill switch.
- The VPN engine rejects connection attempts until persistent Windows traffic enforcement is implemented and verified.
