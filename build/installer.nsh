; WICKED VPN - NSIS installer hooks (electron-builder "nsis.include").
;
; What this does:
;   Install:   registers the bundled Wicked Core Windows service
;              (resources\service\Wicked.Core.exe) by running the bundled
;              resources\scripts\install-service.ps1, then starts it.
;   Uninstall: stops + removes that service registration BEFORE files are
;              deleted, via resources\scripts\uninstall-service.ps1, with an
;              sc.exe fallback if the script is missing.
;
; Honest limits:
;   - If the service binary or script is not bundled (placeholder build),
;     install still completes but shows a warning and the app will report
;     SERVICE UNAVAILABLE. It never pretends the service was installed.
;   - install-service.ps1 defaults the allowed-client SID to the account
;     running the installer. Under a per-machine elevated install that may
;     be an admin account rather than the everyday desktop user; if the app
;     cannot reach the service, re-run install-service.ps1 elevated with
;     -AllowedClientSid set to the desktop user's SID. (Known limitation,
;     documented in docs/CI_WINDOWS_BUILD.md.)
;   - No VPN credential/access key is created or written here. Without a
;     provisioned credential the service runs but cannot open a tunnel,
;     and it must say so honestly instead of faking a connection.
;   - This installer is unsigned until a code-signing certificate exists;
;     Windows SmartScreen warnings are expected. See docs/DIRECTORY_SIGNING.md.

!macro customInit
  ; v0.7.8 upgrade fix: stop the running Wicked Core service and any live
  ; WickedVPN tunnel service BEFORE files are copied. A running service
  ; locks Wicked.Core.exe / wireguard.exe in the install folder, so an
  ; install-over-the-old-copy could fail or silently keep the old binary.
  ; Errors ignored: fresh installs have neither service yet.
  ; ($$ = literal $ in NSIS; the tunnel service name contains one.)
  nsExec::ExecToLog 'sc.exe stop "WireGuardTunnel$$WickedVPN"'
  Pop $0
  nsExec::ExecToLog 'sc.exe stop "WireGuardTunnel$$WickedHomeServer"'
  Pop $0
  nsExec::ExecToLog 'sc.exe stop WickedCore'
  Pop $0
  Sleep 1500
!macroend

!macro customInstall
  ; v0.7.1 cleanup: remove stale shortcuts from old copies so only one
  ; WICKED VPN remains (John had 8 copies). Never deletes user configs.
  DetailPrint "Cleaning old Wicked VPN shortcuts..."
  Delete "$DESKTOP\WickedVpn.lnk"
  Delete "$DESKTOP\WICKED VPN.lnk"
  Delete "$DESKTOP\Wicked VPN.lnk"
  ; $PUBLIC is not an NSIS variable (makensis rejects it); read the
  ; PUBLIC environment variable (C:\Users\Public) instead.
  ReadEnvStr $1 PUBLIC
  StrCmp $1 "" wickedNoPublicDesktop
  Delete "$1\Desktop\WickedVpn.lnk"
  Delete "$1\Desktop\WICKED VPN.lnk"
  wickedNoPublicDesktop:
  Delete "$SMPROGRAMS\WickedVpn.lnk"
  RMDir /r "$SMPROGRAMS\WickedVpn"
  ; v0.7.7: wireguard.exe runs from resources\service\wireguard and loads
  ; wintun.dll from its own folder; CI puts wintun.dll one level up.
  ; Copy it beside wireguard.exe or the tunnel adapter never appears.
  ; v0.8.0: always overwrite — a stale/wrong wintun.dll from an earlier
  ; install must not survive just because a file exists there.
  IfFileExists "$INSTDIR\resources\service\wintun.dll" 0 wickedWintunDone
  CopyFiles /SILENT "$INSTDIR\resources\service\wintun.dll" "$INSTDIR\resources\service\wireguard\wintun.dll"
  wickedWintunDone:
  DetailPrint "Installing Wicked Core service..."
  IfFileExists "$INSTDIR\resources\service\Wicked.Core.exe" 0 wickedServiceMissing
  IfFileExists "$INSTDIR\resources\scripts\install-service.ps1" 0 wickedServiceMissing

  nsExec::ExecToLog 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\resources\scripts\install-service.ps1" -ServiceExePath "$INSTDIR\resources\service\Wicked.Core.exe"'
  Pop $0
  StrCmp $0 "0" wickedServiceInstalled
  MessageBox MB_OK|MB_ICONEXCLAMATION "WICKED VPN was installed, but the Wicked Core service could not be registered (exit code $0). The app will report SERVICE UNAVAILABLE until the service is installed. You can retry by running resources\scripts\install-service.ps1 from an elevated PowerShell." /SD IDOK
  Goto wickedServiceDone

  wickedServiceInstalled:
  DetailPrint "Starting Wicked Core service..."
  nsExec::ExecToLog 'sc.exe start WickedCore'
  Pop $0
  ; 0 = started, 1056 = already running. Anything else is a warning, not a
  ; failed install: the service is registered for automatic start on boot.
  StrCmp $0 "0" wickedServiceDone
  StrCmp $0 "1056" wickedServiceDone
  MessageBox MB_OK|MB_ICONEXCLAMATION "The Wicked Core service was registered but could not be started now (sc.exe exit code $0). It is set to start automatically on boot; the app will report SERVICE UNAVAILABLE until it is running." /SD IDOK
  Goto wickedServiceDone

  wickedServiceMissing:
  MessageBox MB_OK|MB_ICONEXCLAMATION "This build does not bundle the Wicked Core service binary, so no service was installed. The app will honestly report SERVICE UNAVAILABLE. Use a full CI build (WickedVpn-Setup) for the ready-to-run installer." /SD IDOK

  wickedServiceDone:
!macroend

!macro customUnInstall
  ; v0.8.6: remove the Start-with-Windows login item (Electron writes
  ; HKCU Run value named after the product) so uninstall leaves no
  ; stale entry pointing at deleted files. Current user context.
  SetShellVarContext current
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "WICKED VPN"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "electron.app.WICKED VPN"
  ; v0.8.5: remove tunnel services + private-key config too. Leaving
  ; them orphaned a live tunnel auto-starting against deleted binaries.
  DetailPrint "Removing Wicked tunnels..."
  IfFileExists "$INSTDIR\resources\service\wireguard\wireguard.exe" 0 wickedTunnelCleanupDone
  nsExec::ExecToLog '"$INSTDIR\resources\service\wireguard\wireguard.exe" /uninstalltunnelservice WickedVPN'
  Pop $0
  nsExec::ExecToLog '"$INSTDIR\resources\service\wireguard\wireguard.exe" /uninstalltunnelservice WickedHomeServer'
  Pop $0
  wickedTunnelCleanupDone:
  SetShellVarContext all
  RMDir /r "$APPDATA\WickedVPN"
  SetShellVarContext current
  DetailPrint "Removing Wicked Core service..."
  IfFileExists "$INSTDIR\resources\scripts\uninstall-service.ps1" wickedUninstallScript wickedUninstallFallback

  wickedUninstallScript:
  nsExec::ExecToLog 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\resources\scripts\uninstall-service.ps1"'
  Pop $0
  StrCmp $0 "0" wickedUninstallDone
  DetailPrint "uninstall-service.ps1 failed (exit code $0); falling back to sc.exe."
  Goto wickedUninstallFallback

  wickedUninstallFallback:
  ; Stop first (ignore failure: service may already be stopped/absent),
  ; then delete the registration so no orphaned service points at
  ; deleted files.
  nsExec::ExecToLog 'sc.exe stop WickedCore'
  Pop $0
  nsExec::ExecToLog 'sc.exe delete WickedCore'
  Pop $0

  wickedUninstallDone:
!macroend
