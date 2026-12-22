# Access enforcement (v0.2.9) — how approve/deny actually works

1. New account = **pending**. No device registration, no access token, no peer.
2. Admin grants free/plan/trial in the panel → account active.
3. Client signs in: `POST /account/access-token` (account number + device id).
   Backend checks access + plan + device limit, returns a 15-minute
   **Ed25519-signed token** bound to that device and the account's epoch.
4. Client verifies signature (public key from `/access/public-key`), expiry
   (60s clock-skew allowance) and device before connecting to managed servers.
5. **Deny / suspend / revoke / delete** in admin instantly:
   - bumps `accessEpoch` → every outstanding token fails verification,
   - removes the user's WireGuard peers from the registry and queues
     `wg set wg0 peer <key> remove` commands,
   - blocks device registration and new tokens.
6. Each server runs `server/wireguard/peer-sync.sh` (cron) to apply removals.
   Once the peer is gone the tunnel is dead — **a tampered client cannot
   bypass this**, because WireGuard itself rejects unknown peers.
7. Plan/trial expiry is checked at token issue, token verify, device
   registration and peer sync; expired users drop out of the keep list.

Backend env: `ADMIN_TOKEN`, `DATA_FILE` (persistence),
`ACCESS_PRIVATE_KEY_B64` (base64 PKCS8 Ed25519 private key; without it an
ephemeral key is generated and tokens die on restart — health/public-key
endpoint says so honestly).

Honest limits: enforcement is only as live as peer-sync polling (run it every
minute) and only covers Wicked-managed servers. A user's own/home server is
theirs — admin access does not (and should not) control it.
