# Wicked Core IPC v1

The Windows service exposes a local named pipe named `WickedVpn.Control.v1`.

## Security boundary

- The pipe is created with an explicit protected Windows DACL.
- Only the SID in `WICKED_ALLOWED_CLIENT_SID` and LocalSystem receive access.
- The service refuses to start the IPC endpoint when the SID is absent, invalid, or identifies a broad built-in principal (Everyone, Authenticated Users, Users, Interactive, or Guests).
- The SID must identify the intended interactive Windows user. The installer must not configure a shared or broad group.
- The service should run as LocalSystem or another dedicated service identity with only the privileges required by WinTun.
- This is local machine IPC, not a network listener.
- The Electron main process validates that calls originate from the trusted main frame and local application origin. The renderer does not receive a general-purpose pipe API.

## Wire format

Each request and response is one message:

1. Four-byte signed 32-bit little-endian payload length.
2. UTF-8 JSON payload, maximum 16 KiB.

JSON uses web defaults (camelCase property names) with a maximum nesting depth of 8. Unknown properties, duplicate property names (case-insensitive, matching the serializer's property matching) at any nesting level, and non-object top-level JSON values, comments, and trailing commas are rejected. Command, profile ID, and credential-reference fields reject control characters; malformed JSON is rejected before dispatch. Connection phase enum values are serialized as camelCase strings (for example, `disconnected`, `connecting`, `connected`, `disconnecting`, and `faulted`). The service applies a 15-second deadline to an idle pipe accept (so a connected client cannot hold the single pipe instance without sending a request) and a 30-second deadline after a client connects; connect/disconnect calls may be cancelled when the request deadline expires. Command names are limited to 32 characters, profile IDs to 128 characters at the service boundary, and credential references to 128 characters. Serialized responses are also capped at 16 KiB.

Request examples:

```json
{"command":"status"}
```

```json
{"command":"connect","profileId":"profile-001"}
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

Electron main process connects to the pipe. Preload exposes only three fixed methods: status, connect(profileId), and disconnect. Profile IDs are restricted to 1–80 ASCII letters, digits, dots, underscores or hyphens. The renderer cannot select a pipe name, send arbitrary JSON, or provide an access key or credential reference. The service resolves the configured credential internally through its fixed vault reference (`vault:VpnHoodAccessKey`); the renderer must never choose a vault key, environment variable, file path, or secret source.

## Provisioning

The prototype provisioning script `scripts/install-service.ps1` configures the allowed client SID and Windows service registration. It does not install a driver, configure a VPN credential, or start the service. See [Windows desktop host](WINDOWS_DESKTOP.md).

## Current hardening status

- Implemented: explicit SID DACL with broad-principal rejection, bounded length-prefixed JSON requests and responses, strict JSON schema/duplicate-property rejection, JSON depth and field-length limits, control-character rejection, fixed unknown-command response, 15-second idle-accept timeout, 30-second per-request timeout, restricted Electron preload API, sender-frame/origin checks.
- Not yet implemented: per-client rate limiting, integration tests for ACL denial and malformed frames, Windows validation of the DPAPI credential vault, signed production installer, and persistent firewall kill switch.

## Required IPC abuse-resistance tests

Before production, exercise the pipe with an unauthorized SID, a missing or malformed length prefix, zero-length and oversized frames, truncated payloads, invalid UTF-8, malformed JSON, unknown commands, out-of-range profile IDs, slow partial writes, clients that stop reading responses, and repeated connect/disconnect requests. The service must reject invalid frames before allocating unbounded memory, apply a bounded per-client request budget, enforce deadlines, cancel abandoned operations, and avoid logging request payloads or credential material. A malformed client must not terminate the service or affect an established tunnel.

The 16 KiB frame limit and 30-second request deadline are protocol bounds, not proof of rate limiting or denial-of-service resistance. Production acceptance requires measured concurrency limits, bounded queues, and tests demonstrating that a local unprivileged process cannot exhaust service resources.
- The VPN engine rejects connection attempts until persistent Windows traffic enforcement is implemented and verified.
