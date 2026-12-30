# Releasing WickedVpn + in-app auto-update (v0.8.9)

## How updates work for users

The installed app checks the **Tone730/WickedVpn GitHub Releases** feed when
it opens (Settings → "Check for updates on open", ON by default). When a
newer version exists it shows a banner. **Download and install only happen
when the user clicks** Update now / Restart & install. "Later" silences
that version's banner; Settings always shows the state plus a manual
"Check now" button. Updates always go straight to the latest release in
one update — a stale intermediate download is discarded, never installed.
Before installing, the tunnel disconnects; the NSIS hook also stops the
tunnel + Wicked Core service before files are replaced.

Honest limits:

- **No GitHub Release exists yet.** Until the first release is published,
  checks report "No update published yet" — auto-update is not live before
  that, and a merged updater is not proof.
- Builds are **unsigned**. `build.win.verifyUpdateCodeSignature` is `false`
  or electron-updater would reject every unsigned installer. Integrity
  comes from the SHA-512 in `latest.yml` over HTTPS (file matches the
  release, not a verified publisher). SmartScreen may still warn. Remove
  the relaxation when code signing lands.
- Proof = install an older release, publish a newer one, then check →
  download → Restart & install inside the app and confirm the version in
  Settings changed with settings/account intact.

## One-time setup (John, one paste)

Muse cannot push workflow files. Copy `ci/release.yml` whole into
`.github/workflows/release.yml` on GitHub (Add file → Create new file).
Then run it once manually (Actions → Wicked VPN Release → Run workflow):
that is a dry run — builds installer + `latest.yml`, publishes nothing.

## Publishing a release

1. Bump `package.json` version (boundary-safe), merge to main, Windows
   build green.
2. Tag the merge commit `v<version>` (tag must match package.json or the
   workflow refuses) and push the tag.
3. The workflow builds NSIS + portable, verifies `release/latest.yml`
   exists, and publishes the GitHub Release (installer, blockmap,
   `latest.yml`) via electron-builder `--publish always`.
4. Installed older versions see the banner on next open.

First release should be v0.8.10 itself so the next version (v0.8.11+) is
the first real in-app update proof.
