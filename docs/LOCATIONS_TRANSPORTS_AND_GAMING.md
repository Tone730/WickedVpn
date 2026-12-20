# Wicked VPN server locations, transports and gaming performance

## Product goals

Wicked should offer a useful global location catalog and multiple connection choices without pretending that a location or transport is available before it is deployed and health-checked.

The product should optimize for the user's actual goal:
- **Gaming / lowest latency:** choose a nearby healthy gateway using measured RTT, jitter, packet loss and capacity. Avoid distant regions and avoid multi-hop.
- **Fastest available:** choose a healthy gateway with low latency and sufficient measured capacity.
- **Streaming / general use:** choose a nearby healthy gateway with stable throughput and suitable regional availability.
- **Privacy-focused:** offer a multi-hop route only when two independently operated, healthy hops exist and the user accepts extra latency.
- **Manual:** let the user pin a specific country, city and server.

No UI should promise zero ping impact, unlimited speed, or that a VPN cannot affect a game. Encryption, encapsulation, routing distance, server load and ISP peering can all add latency or reduce throughput. The goal is to measure and minimize those costs.

## Location catalog

A production catalog is an authenticated, signed control-plane response, not a hard-coded list in the desktop app.

Each server record should contain:
- stable opaque server ID;
- country and city display names, ISO country code and region;
- coordinates only at city/datacenter granularity (never user location);
- supported transport/protocol capabilities;
- supported IP families;
- health state and maintenance/drain state;
- current capacity/load band, based on aggregate server metrics;
- measured RTT, jitter and packet-loss samples from the client or nearby probes;
- advertised bandwidth tier and current capacity headroom;
- gateway public endpoint and port only where required for authenticated tunnel bootstrap;
- catalog version, issued-at, expiry and signature metadata.

The client must verify signature, expiry, schema version and rollback policy before accepting a catalog. Reject malformed endpoints and stale health records. Do not embed production endpoints or pretend demo entries are live servers.

### Global launch footprint

Build the catalog to support multiple locations in:
- North America: US East, US Central, US West, Canada;
- Europe: UK, Germany, Netherlands, France, Nordics;
- Asia-Pacific: Japan, Singapore, Australia, with additional locations as demand justifies;
- Latin America and other regions as real protected capacity is provisioned.

These are target location groups, not claims that servers currently exist. Launch only locations with real gateway capacity, upstream protection, monitoring and tested failover.

## Connection options

Use a small number of understandable choices, with Advanced mode exposing protocol detail.

### Transport profiles

1. **Automatic (recommended):** negotiate the best mutually supported transport after measuring network conditions. Use conservative fallback only when health checks show it is safe.
2. **WireGuard-based UDP:** preferred low-overhead path when supported by the deployed server infrastructure. Good candidate for gaming and throughput, but may be blocked or shaped on some networks.
3. **QUIC / UDP:** useful where the VPN engine supports it and network conditions favor it. Measure packet loss and congestion behavior; do not assume QUIC is always faster.
4. **TCP fallback:** compatibility path for restrictive networks. Clearly warn that TCP-over-TCP can perform poorly under loss and is not the gaming-first choice.
5. **Stealth / obfuscated transport:** optional compatibility mode for restrictive networks. It may add CPU and latency overhead and must be separately audited.

Do not expose an option until its client implementation, gateway support, key management, firewall exceptions, failure behavior and interoperability tests are complete. The current VpnHood adapter must be treated as its actual supported transport set; do not label it WireGuard or another protocol without verifying the implementation.

### Routing profiles

- **Single-hop:** default route through one selected gateway. Lowest added routing distance and preferred for gaming.
- **Multi-hop:** two independently operated gateways. Optional privacy mode; additional latency and lower throughput are expected.
- **Split tunneling:** later Advanced feature. Requires per-app WFP/ALE enforcement, DNS handling and leak tests before exposure.
- **Local network access:** explicit opt-in with a clear warning that LAN traffic is outside the tunnel.

## Gaming mode

Gaming mode should prioritize stability, not just a low one-time ping:
- choose a nearby gateway with low p50 and p95 RTT;
- measure jitter and packet loss over a rolling window;
- penalize overloaded servers and unstable routes;
- prefer single-hop and low-overhead UDP transports;
- avoid automatic region changes during an active game;
- use hysteresis so tiny metric changes do not cause server flapping;
- reconnect only after a sustained failure threshold and preserve kill-switch enforcement throughout;
- expose the measured VPN overhead and a clear baseline comparison when a safe direct baseline measurement is available;
- allow the user to pin a game region/server manually.

Do not inspect game payloads or collect per-game activity. The client can measure network quality locally and send only privacy-reviewed aggregate infrastructure health data, if telemetry is enabled.

## Server selection algorithm

Candidate eligibility is a hard gate: signed and fresh catalog, healthy state, supported transport, compatible IP family, no maintenance/drain, and sufficient capacity headroom.

For eligible candidates, rank using a weighted score built from:
- RTT (including p95);
- jitter;
- packet loss;
- server utilization and available capacity;
- route stability;
- transport compatibility and observed throughput.

Latency should dominate Gaming mode. Capacity and throughput should carry more weight in Fastest mode. Region preference should dominate when the user pins a country or city.

Use multiple probes and rolling measurements. Never equate a server's self-reported load with actual end-to-end performance. A candidate with lower average ping but high jitter or packet loss may be worse for games.

## Performance engineering

- Use the lowest-overhead supported tunnel data path and avoid unnecessary copies and allocations.
- Keep packet processing off the UI thread.
- Bound queues and apply backpressure; never allow unbounded memory growth under load.
- Tune MTU using safe path-MTU behavior and test fragmentation/black-hole cases.
- Benchmark CPU, memory, throughput, RTT, jitter, packet loss and reconnect time on representative Windows hardware.
- Test congested Wi-Fi, Ethernet, mobile hotspots, high-loss paths and restrictive NAT.
- Keep gateway capacity headroom and drain overloaded nodes before user-visible collapse.
- Use regional peering and multiple upstreams where commercially and operationally available.
- Ensure the DDoS edge and transport path support the actual tunnel protocol and UDP behavior.
- Do not route gaming traffic through multi-hop by default.
- Do not promise that a VPN will improve ping; a better route may improve it in some cases, while encryption and detours may worsen it in others.

## Required quality gates

Before a location is listed as available:
- gateway is deployed in the stated city/region;
- endpoint is protected by the selected DDoS/edge design;
- private origin and management access are verified;
- capacity and health probes are live;
- authentication and key rotation are operational;
- IPv4/IPv6, DNS, WFP and failover tests pass;
- independent packet capture confirms no subscriber-IP leak;
- operational owner, maintenance and incident runbooks exist.

Before a transport is selectable:
- protocol implementation and licensing reviewed;
- cryptographic configuration and key lifecycle reviewed;
- WFP bootstrap exceptions are exact and tested;
- interoperability and NAT traversal tests pass;
- throughput, latency, jitter, loss and CPU benchmarks pass;
- service crash and reconnect behavior pass with lockdown active.

Before Gaming mode is marketed:
- tests cover multiple ISPs and regions, not just one lab;
- p50/p95 latency, jitter, loss and throughput are published with methodology;
- comparisons include a direct connection baseline;
- results are not presented as universal guarantees.

## Current implementation status

The desktop currently contains illustrative sample locations with static latency/load values. They are not real servers. The VPN engine is not yet available for customer use, and no production gateway footprint or transport menu has been deployed. Keep this disclosure visible until the real catalog and engine are connected.
