# VpnHood SERVER on one Linux VPS (owned location)
VpnHood is LGPL-2.1 open source (engine/client/server, C#/.NET, audited).
Origin: VpnHood was the first engine in the original repo John's other
AI prepared (adapter + DPAPI vault in service/Wicked.Core). Wicked Core references VpnHood.Core.Client + WinTun adapter (pinned
in service/Wicked.Core) with a DPAPI access-key vault, and fails closed until
kill-switch lockdown is proven. WireGuard stays primary; VpnHood is the
alternative transport for DPI-heavy networks.
License note (not legal advice): LGPL-2.1 linking in a commercial app is
generally allowed with notices, library source availability, and user
relink/replace ability for the LGPL assemblies; modifications to VpnHood
itself must be shared under LGPL. Get lawyer review before selling.
## One Linux VPS (Oracle Always Free / home / paid VPS)
1. Ubuntu VPS, open the VpnHood server port in cloud firewall.
2. Install official VpnHood SERVER (one command from vpnhood.com/vpnhood-server
   or VpnHood MANAGER over SSH). Review the installer before running it:
   `bash server/vpnhood/install.sh --dry-run` prints the official steps.
3. Generate an access key on the server (`vhserver gen` per official docs).
4. Provision the key into Wicked Core's DPAPI vault (operator flow in
   service/Wicked.Core/README.md) — never ship a shared/sample key.
5. Connect from Wicked; verify IP moves on the map; kill-switch proof last.
