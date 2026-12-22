# IP map, privacy verification & speed (v0.3.6)

Like other VPNs, Wicked now shows **your IP on a world map** (Overview +
Locations): gray pin = real IP, green pin = exit IP, dashed arc = the move,
amber ring = selected location. Clicking a location dot selects it; switching
location + re-checking updates the pin and verifies the exit actually moved.

## How the IP check works (real, no fake)
- Press **Check my IP** → HTTPS lookup to `ipapi.co/json/` (fallback
  `ipwho.is/`), free, no key. Response is parsed/validated
  (`src/lib/ipmap.ts`); bogus/error responses show "unknown", never a
  made-up location.
- **Auto-check on connect/disconnect is a toggle, OFF by default.**
- Privacy note shown in-app: the lookup service sees the IP being checked
  (your VPN exit IP when connected). Before/after IPs are stored only on
  this device; "Clear saved IPs" wipes them.

## IP hiding verification
1. Disconnected → Check my IP (saves **before**).
2. Connect (own/home server today; Wicked locations when servers exist).
3. Check again (**after**) → verdict: **HIDDEN** only if the IP actually
   changed while connected; **NOT-HIDDEN** if identical (tunnel not carrying
   traffic, or home server on the same connection); **UNKNOWN** if unproven.
- Location-match line says whether the exit city/country equals your pick.
  Sample locations have no real server, so their exit will not match — said
  plainly in the UI.
- Privacy score /100: IP hidden 40 + DNS 20 + WebRTC 15 + IPv6 15 +
  kill-switch-proven 10. Points only for proven checks (leak checks live in
  Security); kill switch stays 0 until the Windows proof harness passes.

## Speed priority
- Fastest-server ranking = latency + load×1.2, down/stale excluded; sample
  data is flagged SAMPLE, never sold as measured.
- Tuning: MTU from path − method overhead (WireGuard 1420 on Ethernet),
  PersistentKeepalive 25 behind NAT/mobile, WireGuard fastest, multi-hop /
  obfuscation cost speed.

## More connection methods
IKEv2/IPsec, VLESS+REALITY, Hysteria2, TUIC v5, SSTP, WireGuard-stealth
added as validated imports/preferences (VLESS `security=none` refused).
Only WireGuard tunnels today — labeled in-app, nothing fakes a connection.
