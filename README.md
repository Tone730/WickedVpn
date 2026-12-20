# WICKED VPN

A privacy-first VPN and networking client with a premium desktop experience, modular transport adapters, and a security-first background service.

**Status:** early foundation. This repository currently contains a desktop UI shell and architecture documents. It does not yet establish a VPN tunnel, enforce a kill switch, or provide production network privacy.

## Direction
- Windows-first desktop client with explicit platform boundaries.
- One-click connection experience and optional advanced controls.
- Modular VPN and proxy engines.
- Security enforcement owned by a background service, not the GUI.
- Never display “protected” unless the service confirms enforcement.

## Development
Requirements: Node.js 20.19+ or 22.12+, npm.

    npm install
    npm run dev
    npm run build

## Layout
- src/app — application shell and navigation
- src/styles — design system
- docs — architecture and roadmap

## Engineering rules
1. UI state is not proof of network state.
2. Kill-switch policy must survive renderer crashes and app restarts.
3. Never silently downgrade transport security.
4. Treat imported proxy profiles and subscriptions as untrusted.
5. Keep credentials out of logs and plaintext persistence.
6. Audit third-party dependencies and preserve license obligations.

No project-wide license has been selected yet. Do not assume upstream code can be copied into this repository.