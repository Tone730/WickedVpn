# Wicked home WireGuard server — one click on John's Windows PC.
# Run as Administrator:  powershell -ExecutionPolicy Bypass -File Setup-WickedHomeServer.ps1
# Does: install official WireGuard (winget), generate server+peer keys with
# wg.exe, write configs, open Windows Firewall UDP 51820, install+start the
# WireGuard tunnel service, print public IP + CGNAT check + peer config path.
# Router step stays manual: forward UDP 51820 -> this PC (script prints LAN IP).
$ErrorActionPreference = "Stop"
$Port = 51820; $Dir = "$env:ProgramData\WickedVPN\HomeServer"
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
    ).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Write-Host "Run PowerShell as Administrator, then run this again."; exit 1 }
New-Item -ItemType Directory -Force $Dir | Out-Null
$wg = "$env:ProgramFiles\WireGuard\wg.exe"
if (-not (Test-Path $wg)) {
  Write-Host "Installing official WireGuard via winget..."
  winget install --id WireGuard.WireGuard -e --accept-source-agreements --accept-package-agreements
}
if (-not (Test-Path $wg)) { Write-Host "WireGuard install not found. Install from https://www.wireguard.com/install/ then re-run."; exit 1 }
function New-KeyPair($name) {
  $priv = (& $wg genkey).Trim(); $pub = ($priv | & $wg pubkey).Trim()
  Set-Content "$Dir\$name.key" $priv; Set-Content "$Dir\$name.pub" $pub; return @($priv, $pub) }
$srv = New-KeyPair "server"; $peer = New-KeyPair "peer1"
$lan = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object {
  $_.IPAddress -notlike "169.254*" -and $_.IPAddress -ne "127.0.0.1" } |
  Select-Object -First 1).IPAddress
try { $pubIp = (Invoke-RestMethod "https://api.ipify.org" -TimeoutSec 10).Trim() }
catch { $pubIp = "UNKNOWN (check internet)" }
@"
[Interface]
PrivateKey = $($srv[0])
Address = 10.8.0.1/24
ListenPort = $Port
[Peer]
PublicKey = $($peer[1])
AllowedIPs = 10.8.0.2/32
"@ | Set-Content "$Dir\wicked-home-server.conf"
@"
[Interface]
PrivateKey = $($peer[0])
Address = 10.8.0.2/32
DNS = 1.1.1.1
[Peer]
PublicKey = $($srv[1])
Endpoint = ${pubIp}:$Port
AllowedIPs = 0.0.0.0/0, ::/0
PersistentKeepalive = 25
"@ | Set-Content "$Dir\wicked-home-peer.conf"
# v0.5.9 Simple Connect: LAN-endpoint peer so Wicked on THIS PC can
# auto-import + auto-connect right after setup (handshake proof; exit IP
# stays the home IP on the same PC — phones/away devices see it move).
@"
[Interface]
PrivateKey = $($peer[0])
Address = 10.8.0.2/32
DNS = 1.1.1.1
[Peer]
PublicKey = $($srv[1])
Endpoint = ${lan}:$Port
AllowedIPs = 0.0.0.0/0, ::/0
PersistentKeepalive = 25
"@ | Set-Content "$Dir\wicked-home-peer-lan.conf"
if (-not (Get-NetFirewallRule -DisplayName "Wicked Home WireGuard UDP $Port" -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName "Wicked Home WireGuard UDP $Port" -Direction Inbound `
    -Protocol UDP -LocalPort $Port -Action Allow | Out-Null }
$svc = "$env:ProgramFiles\WireGuard\wireguard.exe"
& $svc /uninstalltunnelservice wicked-home-server 2>$null
& $svc /installtunnelservice "$Dir\wicked-home-server.conf"
Start-Sleep 3
Write-Host ""
Write-Host "Home server tunnel service installed. LAN IP: $lan  Public IP: $pubIp"
Write-Host "ROUTER STEP (manual, 1 minute): forward UDP $Port -> $lan"
Write-Host "CGNAT CHECK: open router status page. If router WAN IP != $pubIp, you are behind CGNAT:"
Write-Host "  port-forward will NOT work. Use Oracle/VPS/VpnHood-on-VPS route instead (docs/SERVER_SETUP_ALL_WAYS.md)."
Write-Host "Peer config (import in Wicked on phone/laptop): $Dir\wicked-home-peer.conf"
Write-Host "DDNS: if public IP changes, use a free DDNS hostname in Endpoint instead of the IP."
Write-Host "Verify: connect peer from phone data (Wi-Fi off), handshake shows, IP = $pubIp."
Write-Host "Keys stay in $Dir - never share server.key."
