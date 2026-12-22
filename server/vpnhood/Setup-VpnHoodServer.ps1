# VpnHood SERVER on home Windows PC — one click (original engine route).
# Run as Administrator: powershell -ExecutionPolicy Bypass -File Setup-VpnHoodServer.ps1
# Downloads the OFFICIAL VpnHood server installer script, shows SHA-256,
# runs it, opens firewall 443 tcp+udp, generates an access key (vh:...).
# Router step manual: forward 443 tcp+udp -> this PC. CGNAT breaks it.
$ErrorActionPreference = "Stop"
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
    ).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Write-Host "Run PowerShell as Administrator, then run this again."; exit 1 }
$url = "https://github.com/vpnhood/VpnHood.App.Server/releases/latest/download/VpnHoodServer-win-x64.ps1"
$tmp = Join-Path $env:TEMP "VpnHoodServer-win-x64.ps1"
Invoke-WebRequest $url -OutFile $tmp
Write-Host "Official installer SHA-256: $((Get-FileHash $tmp -Algorithm SHA256).Hash)"
& powershell -ExecutionPolicy Bypass -File $tmp
foreach ($proto in "TCP", "UDP") {
  if (-not (Get-NetFirewallRule -DisplayName "Wicked VpnHood $proto 443" -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -DisplayName "Wicked VpnHood $proto 443" -Direction Inbound `
      -Protocol $proto -LocalPort 443 -Action Allow | Out-Null } }
$lan = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object {
  $_.IPAddress -notlike "169.254*" -and $_.IPAddress -ne "127.0.0.1" } |
  Select-Object -First 1).IPAddress
try { $pubIp = (Invoke-RestMethod "https://api.ipify.org" -TimeoutSec 10).Trim() }
catch { $pubIp = "UNKNOWN" }
Write-Host "LAN IP: $lan  Public IP: $pubIp"
Write-Host "ROUTER STEP: forward 443 TCP+UDP -> $lan. If router WAN IP != $pubIp you are CGNAT - use Oracle/VPS instead."
$vh = Get-ChildItem "$env:ProgramFiles\VpnHoodServer" -Filter "vhserver*.exe" -Recurse -ErrorAction SilentlyContinue |
  Select-Object -First 1
if ($vh) {
  Write-Host "Generating your access key..."
  $genOut = & $vh.FullName gen -name Wicked -maxClient 5 | Out-String
  # v0.5.9 Simple Connect: write key to a fixed admin-only file; the Wicked
  # service provisions it into the DPAPI vault and deletes the file, so the
  # user never copies/pastes a secret. Fallback: print for manual paste.
  $keyDir = "$env:ProgramData\WickedVPN\HomeServer"
  New-Item -ItemType Directory -Force $keyDir | Out-Null
  $keyFile = "$keyDir\vpnhood-access-key.txt"
  Set-Content $keyFile $genOut
  icacls $keyFile /inheritance:r /grant "SYSTEM:F" "Administrators:F" | Out-Null
  Write-Host "Access key saved for Wicked to pick up automatically (never share it)."
} else {
  Write-Host "vhserver.exe not found under Program Files. Open VpnHood Server app and generate a token there (gen -name Wicked -maxClient 5)."
}
