# WallpaperWizard

Self-hosted, **agentless** desktop wallpaper management for an organization's Windows PCs and MacBooks.

**Version 1.6.0** adds Terminal progress, profile installation verification, and server check-in to MacBook setup. About, Change Log, and the setup terminals show the installed version.

The server uses ping replies and its ARP cache to populate **Network inventory** for the configured IPv4 ranges.
Inventory shows each host's address, available MAC address and hostname, and an estimated operating system.
SSH discovery records each device's host fingerprint for approval. Wallpaper pushes verify that fingerprint before signing in.

- **Targeting:** everyone, a group (e.g. `Sales`, `Lobby`), or a single device, with optional start/end schedule.
  The most specific match wins: device > group > everyone; ties go to the most recently edited wallpaper.
- **Automatic:** changes roll out immediately, and a rescan + re-push runs every N minutes (default 15) so new
  devices, devices that were offline, and schedule changes are picked up.
- **Safe credentials:** the device password is encrypted at rest, never sent back to the browser, and only ever sent
  to approved devices whose SSH host key matches the one seen at discovery.
- **Dashboard:** roles (superadmin / editor), 2FA, IP allowlist for the dashboard, and a full audit log.

## Run it (Docker)

```bash
docker compose up -d --build
```

Open `http://<server>:8080`, create the superadmin account, then:

1. **Push Settings** → save the local ithelpdesk password and the ranges to scan
   (one per line: `192.168.1.0/24`, `10.20.0.15`; max `/20` per range).
2. Run the current Windows or MacBook setup command shown in Push Settings on each device.
3. **Devices** → **Scan now**, then **Approve** the devices you manage.
4. **Wallpapers** → upload a JPG/PNG and choose who gets it.

Open **Documentation** for the setup guide, **Change Log** for app history, or **Script Change Log** for setup script history. The repository also includes [architecture and troubleshooting](DESIGN.md).
Matching host keys preserve saved names, groups, and approvals across upgrades. Run the current setup command when enrolling a device or repairing access to its SSH service.

All state lives in the `wallpaperwizard-data` volume (`/app/data`: `db.json`, `uploads/`, `secret.key`).
Set `WW_SECRET_KEY` (any long random string) in `docker-compose.yml` to keep the password encryption key out of
that volume; set it before saving the device password, as changing it later makes the saved password unreadable
(just re-enter it).

The container needs outbound TCP 22 to the device ranges. On a Linux host the default bridge network works; if your
network blocks NAT'd traffic, use `network_mode: host`.

## Device prerequisites (one-time)

Each device needs SSH turned on once. Open the public `/script` page using the server's LAN address
and usual port to copy the setup command without a dashboard account. The administrator then scans
for and approves the device. Push Settings and Documentation also show the commands.

Reserve the server’s LAN IPv4 address in DHCP for the MAC address of the adapter that reaches clients.
If that address changes, update shared setup links and rerun Windows setup to update the clients’
TCP 22 firewall rule. See **Reserve the server’s LAN IP** in the in-app Documentation.

Run the Windows command in elevated PowerShell and the MacBook command with sudo in Terminal. WallpaperWizard
fetches the scripts from a pinned revision of the public `WallpaperWizard` GitHub repository. The server
needs HTTPS access to `raw.githubusercontent.com`.

The Windows script uses the server’s IPv4 address for its TCP 22 firewall rule and checks the live SSH
banner. If prompted, enter the IPv4 address that the WallpaperWizard server connects from.

On a MacBook, follow the terminal guidance if macOS requests Full Disk Access. You can enable Remote Login
in Sharing settings and rerun the script with your existing Terminal permissions. Both setup scripts
print their public discovery marker when setup completes.

The current MacBook setup command also downloads, verifies, and opens the removable wallpaper test profile. Select it in **System Settings → General → Device Management**, then review it and click **Install**. On older versions of macOS, use **System Preferences → Profiles**. [Apple's profile installation guide](https://support.apple.com/en-gb/guide/mac-help/mh35561/mac)

### MacBook setup options

Use the preview command in Documentation for a read-only check. For a downloaded copy, run `sudo /bin/bash macos.sh --help` for options and exit codes. Setup saves detailed logs beside its lock directory and reports runtime, processed, skipped, planned, error, and exit counts. Use `--verbose` to stream detailed logs. Use the same lock directory for every setup run on a Mac.

| Option | Optional environment default | Built-in default |
| --- | --- | --- |
| `--ssh-config` | `WW_MAC_SETUP_SSH_CONFIG` | `/etc/ssh/sshd_config` |
| `--lock-dir` | `WW_MAC_SETUP_LOCK_DIR` | `/var/db/wallpaperwizard-macos-setup.lock` |
| `--wallpaper-profile` | `WW_MAC_SETUP_PROFILE_URL` | Setup only. Push Settings supplies the profile URL. |
| `--profile-dir` | `WW_MAC_SETUP_PROFILE_DIR` | The invoking user's `~/Library/Caches/WallpaperWizard` |
| `--attempts` | `WW_MAC_SETUP_ATTEMPTS` | `4`, including the initial attempt |
| `--profile-timeout` | `WW_MAC_SETUP_PROFILE_TIMEOUT` | `300` seconds to wait for manual profile approval |

The script uses the Bash and system utilities included with macOS and requires `sudo` plus a local `ithelpdesk` administrator. Profile staging also needs HTTP(S) access to the setup server. The URL cannot contain credentials, a query, or a fragment. The cache holds the verified profile for manual installation. After a forced kill, verify that no setup is running before removing an empty stale lock directory.

The command in Push Settings checks in after macOS confirms installation. A short-lived setup token limits the request to device verification. Check-in uses the client's direct connection IP, which must be in the saved scan ranges. The server reads the SSH host key and leaves new devices Pending. When launched from Apple Terminal, the setup shell exits five seconds after verification. Set the Terminal profile to close the tab on a clean shell exit to close the tab automatically. [Apple Terminal shell settings](https://support.apple.com/guide/terminal/trmlshll/mac)

Setup commands prefer the server's IPv4 address on a configured client network. Open the dashboard using an address that the devices can reach. Set `WW_SETUP_BASE_URL` to an alternate origin if your deployment needs one. Use HTTPS for a
public deployment and route `/setup/windows.ps1`, `/setup/macos.sh`, and `/setup/macos-wallpaper-test.mobileconfig` to the WallpaperWizard server.


| OS | Enable | Notes |
|----|--------|-------|
| Windows 10/11 | OpenSSH Server with TCP 22 reachable from WallpaperWizard | The `WallpaperWizard` task applies from `%USERPROFILE%\.wallpaper`. The shared cache and task script live in `C:\ProgramData\WallpaperWizard`. |
| MacBook | System Settings → General → Sharing → **Remote Login**, allowing the admin account | Applies from `~/.wallpaper` through System Events. Approve the macOS Automation prompt if it appears. If nobody is signed in, the worker retries on the next cycle. |

WallpaperWizard signs in as the local administrator `ithelpdesk` on Windows and macOS.

The setup commands check the local account and its administrator privileges before configuring discovery. **Push** reapplies the current assignment. It uploads the image when the client has no copy with a matching SHA-256 checksum.

### Windows OpenSSH from WallpaperWizard

From Microsoft’s matching Windows 11 Languages and Optional Features ISO or Windows 10 Features on Demand ISO, copy the original OpenSSH Server CAB to the WallpaperWizard server. For an x64 client, use `data/windows-openssh/<build>/amd64/OpenSSH-Server-Package~31bf3856ad364e35~amd64~~.cab`. Use the client's Windows build number and architecture. Docker uses the same layout under `/app/data`. [Microsoft offline installation guide](https://learn.microsoft.com/en-us/troubleshoot/windows-server/system-management-components/cant-install-openssh-features#download-the-fod-iso-images)

Add the client to the scan ranges and run the current command from **Push Settings** on the client. The setup script installs the matching CAB using Windows servicing with `-LimitAccess`. A missing package triggers Windows Update unless the command includes `-OfflineOnly`. Computers with OpenSSH Server already installed skip the download.

## Wallpaper locks

- **macOS payload.** The [wallpaper profile](public/setup/lock-wallpaper-macos.mobileconfig) and [removable test profile](payload/lock-wallpaper-macos-test.mobileconfig) point to `~/.wallpaper/WallpaperWizard.jpg`. Replace an older profile with the matching updated file, then push to populate the new path. To restrict removal to helpdesk, deploy through MDM and configure the helpdesk role there. [Apple profile management](https://support.apple.com/guide/deployment/intro-to-device-management-depc0aadd3fe/web)
- **Windows policy.** Sign in once as `ithelpdesk` and run the current Windows command from **Push Settings** in elevated PowerShell. Setup applies the policy when the PC has a managed image, or queues it for the first wallpaper push. It enables **Prevent changing desktop background** and **Desktop Wallpaper** for existing and future user profiles, with the local `ithelpdesk` profile exempt. Run the [standalone policy script](public/setup/lock-wallpaper-windows.ps1) with `-Unlock` to remove its settings or cancel a queued lock. Sign out and back in to apply changes. [Microsoft Desktop Wallpaper policy](https://learn.microsoft.com/en-us/windows/client-management/mdm/policy-csp-admx-desktop#wallpaper)

## Develop

```bash
npm install
npm run dev      # http://localhost:3000 (Express API + Vite)
npm test         # wallpaper resolution, range expansion, SSH host-key pinning
npm run lint     # type-check
```

Key files: `server.ts` (API, JSON store, scan/push cycle), `devicePush.ts` (SSH discovery and the Windows/macOS
apply scripts), `src/shared/resolveWallpaper.ts` (which wallpaper a device gets), `src/pages/Admin.tsx` (dashboard).

## License

MIT. Built on AdBoard (© 2026 Sanjay KS, MIT). See [LICENSE](LICENSE) and [PRIVACY.md](PRIVACY.md).
