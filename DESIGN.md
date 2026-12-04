# WallpaperWizard architecture

WallpaperWizard is a self-hosted dashboard that discovers Windows PCs and MacBooks on configured network ranges and applies wallpapers over SSH. Run the setup command on each managed device once, then manage assignments from the dashboard.

## Components and communication

```mermaid
flowchart LR
    Browser[Dashboard browser] -->|HTTP or HTTPS| Server[Express API and scan worker]
    Server -->|Settings, device records, audit and images| Data[(Server data directory)]
    Client[Windows PC or MacBook] -->|Setup script download| Server
    Server -->|HTTPS fetch at a pinned revision| GitHub[Public WallpaperWizard repo]
    Server -->|TCP 22 banner and host-key checks| Client
    Server -->|Pinned SSH login and SFTP upload| Client
```

| Component | Responsibility |
| --- | --- |
| React dashboard | First-run setup, sign-in, wallpaper uploads and schedules, device approval, settings, worker status, and change logs. |
| Express server and worker | Serve the UI and APIs, apply role checks, save settings, scan the configured ranges, resolve assignments, and track push results. |
| Data directory | Store `db.json`, uploaded images, and the generated encryption key when an external key is unavailable. The Docker deployment mounts this directory at `/app/data`. |
| Windows PowerShell setup | Check `.\ithelpdesk`, enable OpenSSH, and add the Windows discovery marker. The service restarts when its discovery configuration changes. |
| MacBook shell setup | Check `ithelpdesk` and the Mac hardware model, enable Remote Login, and add the MacBook discovery marker. The dashboard command also opens the verified test profile for approval. Setup can open the Full Disk Access pane if macOS requests it. |

The browser connects to the app's HTTP or HTTPS origin. The default ports are 3000 for the local Node server and 8080 for Docker Compose. The server fetches the setup scripts and Mac test profile from a pinned revision of the public WallpaperWizard GitHub repository and caches each successful download. Setup URLs prefer a server interface on the configured client subnet. `WW_SETUP_BASE_URL` supplies an explicit download origin for deployments that use a different address or port. After setup, the server needs outbound TCP 22 to the managed device, and the device's firewall must allow that connection.

## Discovery and delivery

1. The worker expands the configured IPv4 addresses and ranges, sends one ping per address, and reads the server's ARP cache. **Network inventory** shows ping replies and cached neighbors. Service reachability, MAC vendor prefixes, and hostnames provide OS estimates. ARP entries can outlast the host's connection and are most useful on the server's own subnet.
2. The worker then reads SSH banners on port 22 and collects host keys before authenticating. A key's SHA-256 fingerprint identifies the device across IP changes. SSH results move to **Discovered devices**, and new devices wait for approval.
3. The worker chooses the active, in-schedule wallpaper that most specifically targets the device. A device assignment takes priority over a group assignment, then an organization assignment. At the same priority, the most recently updated wallpaper wins.
4. For an approved device, the server checks the pinned host key before authenticating as `ithelpdesk`. The authenticated session must match the local account and have administrator privileges before any files are changed.
5. The server checks the client's cached image by SHA-256 and uploads an image over SFTP when no matching copy is available. On Windows, the logon task applies from the hidden `%USERPROFILE%\.wallpaper` folder and copies the image into that folder only when its contents differ. On macOS, the push uses the signed-in user's `~/.wallpaper` and applies the image through System Events. When nobody is signed in on a MacBook, the worker retries on a later cycle.
6. The dashboard reports the last result and tracks the applied wallpaper version. Push reapplies the current assignment and reuses any matching image. A scheduled cycle also scans periodically and applies due assignments.

MacBook setup can check in after the local profile is verified. Only a superadmin can obtain the short-lived setup token. The server checks the direct source connection against the saved scan ranges and validates the SSH banner and host key without authenticating or attempting a push. New identities remain pending. Use a direct LAN connection for check-in. Behind a proxy that hides the client address, use the dashboard's normal scan.

## Access and storage

- Dashboard sessions and roles govern who can configure the app. Superadmins manage credentials, discovery settings, approvals, users, access restrictions, and the audit log. Editors can manage wallpaper assignments and request pushes to approved devices.
- Device approval and the pinned host fingerprint govern delivery. Client OS settings manage personal wallpaper permissions and SSH access for other accounts.
- The device password is encrypted with AES-256-GCM. With Docker, back up the data volume. When using `WW_SECRET_KEY`, retain it through your normal secret backup procedure so restored passwords remain usable.
- An upgrade reuses a saved password for the required local ithelpdesk account. If the previous installation used a different username, save the ithelpdesk password in Push Settings.

## Wallpaper locks (work in progress)

- The macOS `com.apple.desktop` profiles read `~/.wallpaper/WallpaperWizard.jpg`. For existing installations, the push refreshes the previous system-wide image if the file already exists. Install the matching updated profile to switch to the home-folder path. Use MDM helpdesk permissions for managed profile removal. The test profile supports manual removal on a standalone Mac.
- The Windows prototype manages `NoChangingWallPaper` in local user profiles and the default profile. It excludes `ithelpdesk` and supports `-Unlock`. The prototype covers the Personalization UI policy. An organization-managed Windows lock also needs the **Desktop Wallpaper** policy.

## Basic troubleshooting

| Symptom | Check |
| --- | --- |
| Device is missing after a scan | Confirm the device is awake and in the configured range. Check Network inventory, then verify that TCP 22 is reachable from the server for SSH enrollment. |
| TCP 22 times out on a Windows PC | Rerun setup with the server’s IPv4 address. Verify the `WallpaperWizard-SSH-TCP` rule is active and that no managed firewall policy blocks that connection. |
| Windows setup stops at the account check | Confirm `.\ithelpdesk` exists, is enabled, and belongs to the local Administrators group. Run the setup command in elevated Windows PowerShell. |
| MacBook setup stops at the account check | Confirm `ithelpdesk` is a local administrator under Users & Groups. Allow it in Remote Login under Sharing and rerun the script. |
| MacBook setup reports an existing lock | Check for another setup process. If a forced interruption left an empty lock directory, remove it after confirming no setup is running. |
| MacBook profile cannot be loaded | Check the setup server URL and the terminal summary. Transient HTTP errors are retried. A checksum mismatch requires a fresh verified copy from the setup server. |
| macOS requests Full Disk Access during setup | Approve Terminal in Privacy & Security, quit and reopen it, and rerun setup. You can also enable Remote Login directly under Sharing. |
| macOS requests System Events during the first push | Choose Allow on the Mac. A previous decision can be changed under Privacy & Security → Automation. Retry the push after approval. |
| Host key changed | Verify the device and its new SSH host key through your normal admin process. Discover and approve the new record after confirming its identity. |
| A push reports authentication or account failure | Verify the password in Push Settings, the local account's administrator rights, and its SSH access. Check Last push on the device row for the failure message. |
| No image appears after a push | Check the current schedule and assignment. Check Last push and confirm an interactive user is signed in. Use Push to reapply the active assignment. |
| Setup command cannot reach the server | Open the dashboard through its LAN address or deployment hostname, then copy the current command. If a branded origin is configured, verify that it routes all `/setup/` downloads to WallpaperWizard. |
| Setup download returns HTTP 502 | Check whether the WallpaperWizard server can reach `raw.githubusercontent.com` over HTTPS, then retry. |

## Source map

- [Express API, scanner, and worker](server.ts)
- [SSH host-key verification and wallpaper delivery](devicePush.ts)
- [Wallpaper assignment resolution](src/shared/resolveWallpaper.ts)
- [LAN observations and OS estimates](src/shared/networkScan.ts)
- [SSH discovery and enrollment checks](src/shared/deviceDiscovery.ts)
- [Setup download URLs](src/shared/setupScripts.ts)
- [Windows setup](public/setup/windows.ps1) and [MacBook setup](public/setup/macos.sh)
