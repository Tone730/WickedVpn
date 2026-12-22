# Server directory signing — design

Status: **DESIGN ONLY. No signed directory service exists yet.** Today the
app ships a sample location directory plus manual import (see
`docs/GO_LIVE.md`); entries that are not real, provisioned servers stay
labeled SAMPLE. This doc defines how the real directory will be
authenticated so a network attacker (or a compromised mirror/CDN) cannot
point Wicked users at attacker-controlled "servers."

## What the directory is

A single versioned JSON document listing everything the client needs to
connect, and nothing it doesn't:

```json
{
  "version": 1,
  "issuedAt": "2026-01-01T00:00:00Z",
  "expiresAt": "2026-01-08T00:00:00Z",
  "servers": [
    {
      "id": "us-east-1",
      "label": "US East",
      "country": "US",
      "city": "…",
      "protocols": ["wireguard"],
      "endpoint": "host-or-ip:51820",
      "publicKey": "…",
      "features": ["multihop-entry"],
      "capacityHint": "normal"
    }
  ]
}
```

Rules:

- **No per-user data in the directory.** Same document for everyone;
  fetching it must not identify the account. No account number, token, or
  device ID sent with the directory request.
- **No fake entries.** A server appears only when provisioned, monitored,
  and accepting real connections. Sample/demo entries never ship in a
  signed production directory.
- Residential regions, if they launch, appear only with real online node
  counts and honest labels (`docs/RESIDENTIAL_NODE_OPERATOR.md`).

## Signing scheme

- **Algorithm**: Ed25519 detached signature over the exact directory bytes
  (canonical JSON serialization defined in code + test vectors, or sign
  the raw response body — raw bytes preferred: no canonicalization bugs).
- **Response format**: directory JSON + `X-Wicked-Directory-Signature`
  (base64) + `X-Wicked-Directory-Key-Id` headers, or a wrapper object
  `{ "payload": "<base64>", "signature": "<base64>", "keyId": "…" }`.
  Wrapper preferred: signature survives proxies/CDNs that mangle headers.
- **Keys**: signing private key offline / in a KMS/HSM, never on the web
  server that serves the directory. Public keys pinned in the app binary
  (shipped with the installer), identified by `keyId` for rotation.
  At least two pinned keys: current + next, so rotation doesn't brick
  older installs.
- **Verification in the client, fail closed**:
  1. Verify signature against a pinned key matching `keyId`. Unknown key
     or bad signature → reject the whole directory, keep last known-good.
  2. Check `issuedAt`/`expiresAt`: expired directory → warn, keep using
     last known-good for existing connections, do not silently accept a
     stale directory forever (hard staleness limit, e.g. 30 days, after
     which the app says the directory is out of date instead of
     pretending locations are current).
  3. Monotonic `version`: never accept a lower version than the highest
     seen (rollback protection), except via app update with new pins.
  4. Schema-validate every field; unknown fields ignored, malformed
     entries reject the document (not just the entry — partial acceptance
     hides tampering).
- **Transport**: HTTPS with normal certificate validation as the first
  layer; the signature is the layer that survives CDN/mirror compromise.
  Directory may be mirrored anywhere precisely because it is signed.

## Key rotation + compromise plan

- Rotate on a schedule (e.g. yearly) and immediately on suspected
  compromise: publish directory signed by "next" key, ship app update
  pinning a new "next," revoke old `keyId` in a signed revocation list
  with the same fail-closed rules.
- Compromise of the directory signing key does **not** expose user
  traffic or account data (it can only misdirect new connections), but
  treat it as a security incident: rotate, publish a transparency note,
  force directory refresh.
- Signing events logged (who/what signed which version when) in an
  append-only ops log; directory versions archived publicly so anyone can
  audit what clients were told and when (transparency log / public repo
  of signed directories).

## Related signed artifacts (same pattern)

- **App updates**: signed update manifest + signed installer; client
  verifies before installing. Until a code-signing certificate exists,
  installers are unsigned and docs/UI must say so (SmartScreen warnings
  are expected — see `docs/CI_WINDOWS_BUILD.md`).
- **Abuse blocklist / category policy** pushed to residential nodes:
  signed config, same key discipline, separate key.
- **Threat-intel feeds**: signed, versioned, freshness + rollback checks
  (already a roadmap item).

## Implementation checklist

- [ ] Canonical payload format + test vectors (valid, tampered, expired,
      rolled-back, unknown-key cases all covered by tests).
- [ ] Key generation ceremony documented; private key offline/KMS.
- [ ] Client verification fail-closed with last-known-good cache.
- [ ] Public archive of signed directory versions.
- [ ] Rotation drill performed once before launch, not just written down.
