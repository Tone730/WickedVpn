# CI Windows build — ready-to-run EXE

Status: **workflow written, not yet active.** Muse cannot push GitHub
Actions workflow files (`.github/workflows/*`) — GitHub blocks that for
Muse's connection. So the complete, ready-to-paste workflow lives at
[`ci/windows-build.yml`](../ci/windows-build.yml) and John pastes it into
`.github/workflows/windows-build.yml` once. That is the only manual step;
everything after it is automatic.

## John's one step

1. On GitHub, open the repo → **Add file → Create new file**.
2. Name it exactly: `.github/workflows/windows-build.yml`
3. Paste the entire contents of `ci/windows-build.yml`. Commit.
4. Go to the **Actions** tab → **Wicked VPN Windows Build** → **Run
   workflow** (or just push to `main` — it also runs automatically).
5. When the run is green, open it and download the **WickedVpn-Setup**
   artifact at the bottom. Inside:
   - `WickedVpn-Setup-0.2.0.exe` — the installer (version from
     `package.json`).
   - `WickedVpn-Portable-0.2.0.exe` — portable, no install.
   - `SHA256SUMS.txt` — checksums of both.

## What the workflow does

1. `npm ci` (exact lockfile), builds the UI, runs the desktop tests.
2. Publishes the Wicked Core service **self-contained**
   (`dotnet publish -r win-x64 --self-contained true`), so the target PC
   needs no separate .NET runtime install. Fails the build if
   `Wicked.Core.exe` is missing — no placeholder installers.
3. Downloads the **official signed WinTun 0.14.1** zip from wintun.net,
   verifies its pinned SHA-256
   (`07c256185d6ee3652e09fa55c0b673e2624b565e02c4b9091c79ca7d2f24ef51`)
   and the DLL's Authenticode signature, and bundles `wintun.dll` both in
   `resources/wintun` and beside the service exe. Any verification failure
   fails the build instead of shipping an unverified driver.
4. Decodes the app icon and runs
   `electron-builder --win nsis portable --publish never`.
5. Verifies both EXEs exist, writes `SHA256SUMS.txt`, prints an honest
   summary, and uploads everything as the **WickedVpn-Setup** artifact
   (kept 30 days).

## Installer behavior (`build/installer.nsh` + `package.json` build config)

- NSIS, per-machine, install-directory choice, desktop + Start Menu
  shortcuts, app data kept on uninstall.
- On install: runs the bundled `install-service.ps1` to register the
  **WickedCore** service (automatic start, recovery actions), then starts
  it. If the service binary/script is missing (placeholder build) or
  registration fails, the installer says so in a warning and the app
  reports SERVICE UNAVAILABLE — it never claims success it didn't get.
- On uninstall: stops and removes the service registration first (bundled
  `uninstall-service.ps1`, `sc.exe` fallback), so no orphaned service
  points at deleted files.
- Portable EXE does **not** register the service (portable apps extract to
  a temp folder; a service pointing there would break). It is UI-only
  until the full installer is used. Labeled as such in the CI summary.

## Honest limits — read before calling it "done"

- **Unsigned.** No code-signing certificate exists yet, so Windows
  SmartScreen will warn ("Windows protected your PC" → More info → Run
  anyway). That warning is real and expected until a certificate is
  bought and wired into CI secrets. See `docs/DIRECTORY_SIGNING.md`.
- **Ready-to-run ≠ tunnel proven.** The installer bundles the real service
  + driver and starts the service, but a live tunnel still needs a
  provisioned server credential and leak testing on a real PC
  (`docs/GO_LIVE.md` step 2). Without a credential the service must
  report that honestly — a Connect button that fakes success is a bug.
- **Allowed-client SID limitation.** `install-service.ps1` defaults the
  allowed desktop user to whoever ran the installer. Under an elevated
  per-machine install that can be an admin account instead of the
  everyday user; if the app can't reach the service, re-run
  `resources\scripts\install-service.ps1` from elevated PowerShell with
  `-AllowedClientSid <desktop user SID>`. Fixing this properly (detecting
  the interactive user in the installer) is a follow-up.
- **Not yet run.** This workflow has not executed on GitHub yet — it
  cannot until John pastes it in. First run may surface real issues
  (.NET version availability on the runner, VpnHood publish quirks);
  those get fixed from the actual run log, not assumed away.
