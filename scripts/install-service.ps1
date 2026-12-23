[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [Parameter(Mandatory = $true)]
    [ValidateScript({ Test-Path -LiteralPath $_ -PathType Leaf })]
    [string]$ServiceExePath,

    # Default: the interactive desktop user (owner of explorer.exe), NOT
    # whoever approved the UAC prompt. If an admin account different from
    # the everyday desktop user elevates the installer, using the elevated
    # identity would ACL the control pipe to the wrong user and the app
    # could never reach the service. Falls back to the current identity.
    [string]$AllowedClientSid = $(
        $desktopSid = $null
        try {
            $explorer = Get-CimInstance Win32_Process -Filter "Name='explorer.exe'" |
                Select-Object -First 1
            if ($explorer) {
                $owner = Invoke-CimMethod -InputObject $explorer -MethodName GetOwnerSid
                if ($owner.ReturnValue -eq 0 -and $owner.Sid) { $desktopSid = $owner.Sid }
            }
        } catch { }
        if ($desktopSid) { $desktopSid }
        else { [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value }
    )
)

$ErrorActionPreference = "Stop"

$principal = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw "Run this installer from an elevated PowerShell session."
}

try {
    $sid = [System.Security.Principal.SecurityIdentifier]::new($AllowedClientSid)
} catch {
    throw "AllowedClientSid must be a valid Windows SID."
}

$resolvedExe = (Resolve-Path -LiteralPath $ServiceExePath).Path
$serviceName = "WickedCore"
$displayName = "Wicked Core"
$binaryPath = '"' + $resolvedExe + '"'

if ($PSCmdlet.ShouldProcess($serviceName, "Install or update Windows service")) {
    # This is an access-control identifier, not a credential. Never place VPN keys here.
    [Environment]::SetEnvironmentVariable(
        "WICKED_ALLOWED_CLIENT_SID",
        $sid.Value,
        [EnvironmentVariableTarget]::Machine
    )

    $existing = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
    if ($existing) {
        if ($existing.Status -ne [System.ServiceProcess.ServiceControllerStatus]::Stopped) {
            Stop-Service -Name $serviceName -Force
            $existing.WaitForStatus([System.ServiceProcess.ServiceControllerStatus]::Stopped, [TimeSpan]::FromSeconds(30))
        }
        & sc.exe config $serviceName "binPath= $binaryPath" "start= auto" "DisplayName= $displayName" | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "sc.exe config failed with exit code $LASTEXITCODE." }
    } else {
        New-Service -Name $serviceName -BinaryPathName $binaryPath -DisplayName $displayName -StartupType Automatic | Out-Null
    }

    & sc.exe failure $serviceName "reset= 86400" "actions= restart/5000/restart/15000/restart/30000" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Could not configure service recovery actions." }

    Write-Host "Wicked Core service installed."
    Write-Host "Allowed desktop user SID: $($sid.Value)"
    Write-Host "The service has not been started. Configure a protected VPN credential provider before enabling live connections."
    Write-Host "No VPN access key was written by this script."
}
