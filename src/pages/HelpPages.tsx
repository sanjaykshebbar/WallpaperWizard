import { useEffect, type ReactNode } from 'react';
import { Link, useLocation, useOutletContext } from 'react-router-dom';
import { version } from '../../package.json';
import type { SetupDownloadUrls } from '../types';
import { DEVICE_ADMIN } from '../shared/deviceAccount';
import { macSetupCommand, windowsSetupCommand } from '../shared/setupCommands';

const link = 'text-blue-600 underline underline-offset-2 hover:no-underline';
const list = 'list-disc space-y-2 pl-5';
const commandBlock = 'mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100 select-all';

function Article({ children }: { children: ReactNode }) {
  return (
    <article className="mx-auto max-w-[76ch] space-y-7 rounded-xl border border-slate-200 bg-white p-4 text-sm leading-relaxed text-slate-700 sm:p-8">
      {children}
    </article>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-4 space-y-3 border-t border-slate-200 pt-5">
      <h2 id={`${id}-heading`} className="text-lg font-semibold leading-snug text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

export function ChangeLog() {
  return (
    <Article>
      <p className="font-medium text-slate-900">Installed version <code>v{version}</code></p>
      <Section id="version-1-6-0" title="v1.6.0">
        <p>MacBook setup shows interactive progress, waits for the removable profile's installation, and checks in with the server for device review.</p>
      </Section>
      <Section id="version-1-5-2" title="v1.5.2">
        <p>MacBook setup now offers dry-run, structured logs, and a run summary. A setup lock prevents overlap, and profile downloads retry transient failures before verifying the checksum.</p>
      </Section>
      <Section id="version-1-5-1" title="v1.5.1">
        <p>MacBook setup now verifies and opens the removable wallpaper test profile. Finish installation in Device Management.</p>
      </Section>
      <Section id="version-1-5-0" title="v1.5.0">
        <ul className={list}>
          <li>Built-in LAN inventory finds hosts before SSH enrollment. Scan progress shows LAN discovery and SSH checks separately.</li>
          <li>Setup commands prefer the server interface on the configured client subnet. Windows and macOS pushes use the local <code>{DEVICE_ADMIN}</code> username and the password in Push Settings.</li>
          <li>Both platforms apply wallpaper from the signed-in user's hidden <code>.wallpaper</code> folder.</li>
          <li>Repeat pushes verify the cached image by SHA-256 and reapply matching content. New, missing, or changed files are uploaded and applied.</li>
          <li>The macOS wallpaper payload and Windows wallpaper-lock setting are documented as work in progress.</li>
        </ul>
        <Link className={link} to="/admin/script-changelog">Read the script changes</Link>
      </Section>
      <Section id="version-1-4-3" title="v1.4.3">
        <p>Windows setup verifies the live SSH marker and creates an inbound TCP 22 rule scoped to the WallpaperWizard server’s IPv4 address.</p>
      </Section>
      <Section id="version-1-4-2" title="v1.4.2">
        <p>The server fetches a pinned setup script from the public WallpaperWizard GitHub repository. The dashboard displays the server’s download links.</p>
      </Section>
      <Section id="version-1-4-1" title="v1.4.1">
        <p>WallpaperWizard serves the setup scripts from the installed application. Push Settings, Documentation, and Script Change Log use the server’s download links.</p>
      </Section>
      <Section id="version-1-4" title="v1.4.0">
        <p>Wallpaper pushes require the local ithelpdesk administrator account. The dashboard verifies the signed-in account and its administrator privileges on the device before changing a wallpaper.</p>
        <Link className={link} to="/admin/script-changelog">Read the setup script changes</Link>
      </Section>
      <Section id="version-1-3" title="v1.3.0">
        <p>Windows and MacBook setup now use a fixed discovery SHA marker per platform. Run the current setup command on each managed device, then scan. The server continues to pin each device’s own SSH host key and require approval for new devices.</p>
      </Section>
      <Section id="version-1-2" title="v1.2.0">
        <p>Added one-use MacBook setup commands that submitted SSH fingerprints for enrollment.</p>
      </Section>
      <Section id="version-1-1" title="v1.1.0">
        <ul className={list}>
          <li>Discovered devices now shows Windows PCs and enrolled MacBooks. Linux servers, other SSH hosts, and unclassified records are hidden.</li>
          <li>The MacBook setup script prints the SSH fingerprint required for enrollment. New Windows PCs require administrator approval before WallpaperWizard can push to them.</li>
          <li>Both setup scripts display progress, explain failures, and show the next steps.</li>
          <li>Change Log and Documentation are available next to About in the dashboard.</li>
        </ul>
        <p>After upgrading, rescan Windows PCs and enroll existing MacBooks. A matching host key keeps the device’s saved name, group, and approval.</p>
      </Section>
      <Section id="version-1-0" title="v1.0.0">
        <ul className={list}>
          <li>Initial self-hosted dashboard with SSH discovery, approvals, and agentless wallpaper delivery.</li>
          <li>Organization, group, and device targeting with optional schedules.</li>
          <li>Superadmin and editor roles, account two-factor authentication, dashboard IP restrictions, and an audit log.</li>
        </ul>
      </Section>
      <Link className={link} to="/admin/documentation">Read the documentation</Link>
    </Article>
  );
}

export function ScriptChangeLog() {
  const setupScripts = useOutletContext<SetupDownloadUrls | undefined>();
  return (
    <Article>
      <p>The setup scripts prepare Windows PCs and MacBooks for discovery and wallpaper delivery. Use the current commands in Push Settings when configuring a device.</p>
      <Section id="script-windows-openssh" title="Windows OpenSSH from WallpaperWizard">
        <p>Windows setup checks WallpaperWizard for a matching OpenSSH Server package before using Windows Update. <Link className={link} to="/admin/documentation#windows-openssh">Stage the Microsoft package</Link></p>
      </Section>
      <Section id="script-windows-policy" title="Windows desktop wallpaper policy">
        <p>The Windows lock script now configures both desktop policies and uses a protected image that WallpaperWizard refreshes during pushes. <Link className={link} to="/admin/documentation#wallpaper-lock-preview">Enable or remove the Windows lock</Link></p>
      </Section>
      <Section id="script-v1-6-0" title="v1.6.0 · MacBook setup and check-in">
        <p>MacBook setup shows a spinner in Terminal and keeps detailed step output in its log. It verifies the installed test profile, then checks in with the server for approval.</p>
      </Section>
      <Section id="script-v1-5-2" title="v1.5.2 · MacBook setup reliability">
        <p>Setup validates permissions and paths before making changes, skips completed steps, and cleans up its temporary files and lock. The script reuses its verified test profile and reports specific exit codes. Run with <code>--help</code> for the available options.</p>
      </Section>
      <Section id="script-v1-5-1" title="v1.5.1 · MacBook test profile">
        <p>After SSH setup, the MacBook script downloads the removable test profile from the setup server, verifies its checksum, and opens it for administrator approval. The terminal reports where to finish the installation.</p>
      </Section>
      <Section id="script-v1-5-0" title="v1.5.0 · Setup and wallpaper delivery">
        <ul className={list}>
          <li>Windows PowerShell and MacBook Terminal display the setup script version. The dashboard retrieves both scripts from a pinned GitHub revision.</li>
          <li>Windows commands use the server address selected for the scan ranges. The setup script checks the SSH listener and configures the firewall rule for that address.</li>
          <li>The Windows logon task and macOS push create the desktop user's hidden <code>.wallpaper</code> folder as needed. A matching cached image is reused on repeat pushes.</li>
        </ul>
        <Link className={link} to="/admin/documentation#wallpaper-lock-preview">Read about wallpaper locks</Link>
      </Section>
      <Section id="script-v1-4-3" title="v1.4.3 · Windows discovery connectivity">
        <p>The Windows script checks the live SSH banner before reporting success. Its dedicated TCP 22 rule permits the WallpaperWizard server’s IPv4 address on the active Windows network profile, including Public.</p>
      </Section>
      <Section id="script-v1-4" title="v1.4.0 · Local administrator checks">
        <ul className={list}>
          <li>The Windows script checks that <code>{DEVICE_ADMIN}</code> exists, is enabled, and belongs to the local Administrators group.</li>
          <li>The MacBook script checks that <code>{DEVICE_ADMIN}</code> is a local administrator and reminds you to allow it in Remote Login settings.</li>
        </ul>
      </Section>
      <Section id="script-v1-3" title="v1.3.0 · Discovery markers">
        <p>Both setup scripts add a platform SHA marker to the SSH banner. The scripts validate the SSH configuration before applying it. Windows restarts OpenSSH to load the marker.</p>
      </Section>
      <Section id="script-v1-2" title="v1.2.0 · MacBook enrollment">
        <p>The MacBook script supported one-use commands that submitted the host fingerprint to the server. v1.3.0 introduced discovery markers.</p>
      </Section>
      <Section id="script-v1-1" title="v1.1.0 · Setup progress and permissions">
        <p>Both scripts added progress and recovery instructions. MacBook setup can open the Full Disk Access pane when macOS asks for approval.</p>
      </Section>
      {setupScripts && <div className="flex flex-wrap gap-x-5 gap-y-2">
        <a className={link} href={setupScripts.windows} target="_blank" rel="noreferrer">Windows setup script</a>
        <a className={link} href={setupScripts.macos} target="_blank" rel="noreferrer">MacBook setup script</a>
      </div>}
    </Article>
  );
}

export function Documentation() {
  const setupScripts = useOutletContext<(SetupDownloadUrls & { serverAddress: string; setupToken?: string }) | undefined>();
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  const sections = [
    ['how-it-works', 'How WallpaperWizard works'],
    ['setup-devices', 'Set up Windows PCs and MacBooks'],
    ['windows-openssh', 'Install Windows OpenSSH from WallpaperWizard'],
    ['discover-devices', 'Discover and approve devices'],
    ['assign-wallpapers', 'Assign and schedule wallpapers'],
    ['wallpaper-lock-preview', 'Wallpaper locks'],
    ['manage-access', 'Manage access and server data'],
    ['safeguard-device-password', 'Safeguard the device password'],
    ['troubleshoot', 'Troubleshoot discovery and pushes']
  ];

  return (
    <Article>
      <p>Use WallpaperWizard to assign desktop wallpapers to Windows PCs and MacBooks you manage. Run the setup script once on each device, then manage wallpaper assignments from the dashboard.</p>
      <nav aria-label="On this page" className="space-y-2 bg-slate-50 rounded-lg p-4">
        <h2 className="font-semibold text-slate-900">On this page</h2>
        <ul className="space-y-1.5">
          {sections.map(([id, title]) => <li key={id}><a href={`#${id}`} className={link}>{title}</a></li>)}
        </ul>
      </nav>

      <Section id="how-it-works" title="How WallpaperWizard works">
        <p>For quicker discovery, run the <a className={link} href="#setup-devices">Windows or MacBook setup script</a> on each client before selecting <strong>Devices → Scan now</strong>. Add the client addresses or subnets in <strong>Push Settings</strong>. Setup enables SSH so WallpaperWizard can find the clients in those ranges and list them under <strong>Discovered devices</strong> for approval.</p>
        <p>The server first checks the configured IPv4 ranges for ping replies and reads its local network neighbor cache. Network inventory shows the IP, hostname and MAC address when available, and the likely operating system. Cached entries can include devices that have since gone offline.</p>
        <p>The server then checks TCP port 22 for SSH enrollment and saves each responding device’s public SSH host key before authenticating.</p>
        <p>For an approved device with an applicable wallpaper, the server checks the full host key before authenticating, then verifies the operating system and checks MacBook hardware before uploading. It uses the local device admin account from Push Settings.</p>
        <ul className={list}>
          <li><strong>Windows</strong> uses a scheduled task to apply wallpaper from the hidden <code>%USERPROFILE%\.wallpaper</code> folder, both during the current session and at sign-in.</li>
          <li><strong>MacBook</strong> applies wallpaper from <code>~/.wallpaper</code> in the active desktop session. The worker retries on a later cycle when nobody is signed in.</li>
        </ul>
      </Section>

      <Section id="setup-devices" title="Set up Windows PCs and MacBooks">
        <ol className="list-decimal space-y-3 pl-5">
          <li>Sign in as a superadmin. In <strong>Push Settings</strong>, save the password for the local <code>{DEVICE_ADMIN}</code> administrator account on your Windows PCs and MacBooks. Allow the MacBook account in Remote Login settings.</li>
          <li>Add the IP addresses or IPv4 CIDR ranges you manage, one per line. A single range can be as large as <code>/20</code>, and a scan checks up to 4,096 addresses across all ranges. The server must be able to reach device TCP port 22.</li>
          <li>
            Run the current command on each client device. Your WallpaperWizard server retrieves the setup script from GitHub. Use a server address that the client device can reach.
            {setupScripts ? (
              <>
                <h3 className="mt-3 font-semibold text-slate-900">Windows 10/11</h3>
                <p>Open Windows PowerShell with <strong>Run as administrator</strong> and run this command.</p>
                <pre className={commandBlock}><code>{windowsSetupCommand(setupScripts.windows, setupScripts.serverAddress)}</code></pre>
                <p className="mt-2">If prompted, enter the WallpaperWizard server’s IPv4 address. Use the address the server connects from when it scans this PC.</p>
                <p className="mt-2"><a className={link} href="#windows-openssh">Install OpenSSH from the WallpaperWizard server</a> to avoid a Windows Update download on each client.</p>
                <h3 className="mt-3 font-semibold text-slate-900">MacBook</h3>
                <p>Open Terminal and run the setup script with <code>sudo</code>.</p>
                <pre className={commandBlock}><code>{macSetupCommand(setupScripts.macos, setupScripts.macosProfile, { token: setupScripts.setupToken })}</code></pre>
                <details className="mt-2">
                  <summary className="cursor-pointer font-medium">Preview MacBook setup</summary>
                  <pre className={commandBlock}><code>{macSetupCommand(setupScripts.macos, setupScripts.macosProfile, { dryRun: true })}</code></pre>
                </details>
                <p className="mt-2">If macOS requests Full Disk Access, setup opens the approval pane. Enable Terminal in <strong>Privacy &amp; Security → Full Disk Access</strong>, then quit and reopen Terminal before rerunning setup. You can also enable Remote Login directly in <strong>System Settings → General → Sharing</strong> and rerun setup.</p>
                <p className="mt-2">Setup opens the verified profile and its approval pane. On macOS 15 and later, select it under <strong>System Settings → General → Device Management → Downloaded</strong>, review it, and click <strong>Install</strong>. On macOS 13–14, use <strong>Privacy &amp; Security → Profiles</strong>. On earlier versions, use <strong>System Preferences → Profiles</strong>. Setup verifies installation and checks in with WallpaperWizard. <a className={link} href="https://support.apple.com/en-gb/guide/mac-help/mh35561/mac">Apple’s profile installation guide</a></p>
                <p>The setup shell exits five seconds after verification. To close the tab automatically, set your Terminal profile’s <strong>When the shell exits</strong> option to <strong>Close if the shell exited cleanly</strong>. <a className={link} href="https://support.apple.com/guide/terminal/trmlshll/mac">Apple Terminal shell settings</a></p>
              </>
            ) : <p role="status">Loading setup commands…</p>}
          </li>
        </ol>
      </Section>

      <Section id="windows-openssh" title="Install Windows OpenSSH from WallpaperWizard">
        <p>Stage the Microsoft OpenSSH Server Features on Demand package once per Windows build and architecture. Clients in the configured scan ranges can then download it directly from WallpaperWizard and install it with Windows servicing. <a className={link} href="https://learn.microsoft.com/en-us/troubleshoot/windows-server/system-management-components/cant-install-openssh-features#download-the-fod-iso-images">Microsoft offline installation guide</a></p>
        <ol className="list-decimal space-y-2 pl-5">
          <li>Use <code>winver</code> to find the client’s build number before the first dot. Get the matching Windows 11 Languages and Optional Features ISO or Windows 10 Features on Demand ISO from Microsoft.</li>
          <li>Mount the ISO and copy the original <code>OpenSSH-Server-Package~31bf3856ad364e35~amd64~~.cab</code> into <code>data/windows-openssh/&lt;build&gt;/amd64/</code> on the WallpaperWizard server. For ARM64 or 32-bit Windows, use the package and folder for <code>arm64</code> or <code>x86</code>. For Docker, the folder belongs under <code>/app/data</code> in the data volume.</li>
          <li>Run the latest command from <strong>Push Settings</strong> in elevated Windows PowerShell using the server’s LAN address. Setup identifies the build and architecture automatically and skips this step if OpenSSH Server is already installed.</li>
        </ol>
        <p>If the server has no matching package available, the regular setup command falls back to Windows Update. Append <code>-OfflineOnly</code> to stop instead of using Windows Update.</p>
      </Section>

      <Section id="discover-devices" title="Discover and approve devices">
        <ol className="list-decimal space-y-2 pl-5">
          <li>Go to <strong>Devices</strong> and select <strong>Scan now</strong>. Check <strong>Network inventory</strong> for hosts that still need SSH setup. Run the appropriate setup command on your Windows PC or MacBook, then scan again.</li>
          <li>Verify each new SSH device before selecting <strong>Approve</strong>. The pinned host key identifies the individual device.</li>
          <li>Give a device a recognizable name and an optional group, such as Sales or Lobby. Set the status to <strong>Ignored</strong> to keep a device out of push runs.</li>
        </ol>
        <p>A matching SSH host key preserves a device’s saved name, group, and approval across scans.</p>
        <p>MacBook check-in works over a direct connection from a configured scan range. It sends no device password and leaves new devices <strong>Pending</strong>. If check-in is unavailable, use <strong>Scan now</strong>.</p>
      </Section>

      <Section id="assign-wallpapers" title="Assign and schedule wallpapers">
        <p>Open <strong>Wallpapers</strong>, upload a JPG or PNG up to 20 MB, and give it a title. Choose everyone, a group, or a specific device. Set an optional start and end time, make the wallpaper active, and save.</p>
        <p>The active wallpaper targeting the device directly takes priority over a group wallpaper, which takes priority over one assigned to everyone. At the same priority, the most recently updated matching wallpaper applies.</p>
        <p>Changes trigger a push when the worker is available. The worker also runs periodically, every 15 minutes by default. Use <strong>Push</strong> on a device or <strong>Push to all</strong> to reapply the current assignment. A matching image is reused from the client. Check <strong>Last push</strong> for the outcome.</p>
        <p>When a wallpaper expires without a matching replacement, the device keeps the image already applied.</p>
      </Section>

      <Section id="wallpaper-lock-preview" title="Wallpaper locks">
        <h3 className="font-semibold text-slate-900">macOS desktop payload (preview)</h3>
        <p>The <code>com.apple.desktop</code> payload points to <code>~/.wallpaper/WallpaperWizard.jpg</code>, which WallpaperWizard populates during a push. The test profile is removable under <strong>System Settings → General → Device Management</strong>. Replace any older profile with its matching updated file and push again to populate the home-folder path.</p>
        <p>For managed removal, deploy the profile through MDM and grant removal permissions to the helpdesk role there. A manually installed profile cannot assign exclusive removal rights to the local <code>{DEVICE_ADMIN}</code> account. <a className={link} href="https://support.apple.com/guide/deployment/intro-to-device-management-depc0aadd3fe/web">Apple profile management</a></p>
        <h3 className="font-semibold text-slate-900">Windows desktop wallpaper policy</h3>
        <p>On Windows Pro, Enterprise, and Education, the local script enables <strong>Prevent changing desktop background</strong> and <strong>Desktop Wallpaper</strong> for existing and future user profiles, with the local <code>{DEVICE_ADMIN}</code> profile exempt. WallpaperWizard publishes the assigned wallpaper to <code>%ProgramFiles%\WallpaperWizard\WallpaperWizard.jpg</code>. Standard users have read access to that copy, and subsequent pushes refresh it when the image changes. <a className={link} href="https://learn.microsoft.com/en-us/windows/client-management/mdm/policy-csp-admx-desktop#wallpaper">Microsoft Desktop Wallpaper policy</a></p>
        <ol className="list-decimal space-y-2 pl-5">
          <li>Sign in to Windows once as <code>{DEVICE_ADMIN}</code> to create its exempt profile.</li>
          <li>Push a wallpaper to this PC from WallpaperWizard to prepare the managed image.</li>
          <li>{setupScripts?.windowsPolicy ? <a className={link} href={setupScripts.windowsPolicy} download>Download the Windows policy script</a> : 'Download the Windows policy script'} and review it. From the download folder in elevated Windows PowerShell, run <code>Unblock-File .\lock-wallpaper-windows.ps1</code>, then <code>powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\lock-wallpaper-windows.ps1</code>.</li>
          <li>Sign out and back in as a standard user. Confirm the managed wallpaper is visible and the Background controls in Personalization are disabled.</li>
        </ol>
        <p>To remove WallpaperWizard’s settings, add <code>-Unlock</code> to the end of the command and sign in again. Review any existing Group Policy or MDM wallpaper settings if they conflict with the local lock. Local administrators can override local policies.</p>
      </Section>

      <Section id="manage-access" title="Manage access and server data">
        <ul className={list}>
          <li>Superadmins manage users, device approvals, push settings, IP restrictions, and the audit log. Editors can manage wallpapers and request pushes to approved devices.</li>
          <li>In <strong>Account &amp; Security</strong>, enable two-factor authentication if required. <strong>Access Restrictions</strong> controls which IPs can access the dashboard.</li>
          <li>Back up the server’s <code>data</code> directory or the <code>wallpaperwizard-data</code> Docker volume. It contains the database and uploaded images.</li>
        </ul>
      </Section>

      <Section id="safeguard-device-password" title="Safeguard the device password">
        <p>WallpaperWizard stores one shared password for the local <code>{DEVICE_ADMIN}</code> account. The server encrypts it with AES-256-GCM in <code>data/db.json</code>. The dashboard shows whether a password is saved. The server decrypts it for SSH sign-in to approved devices whose host key matches.</p>
        <ul className={list}>
          <li><strong>Use HTTPS for Push Settings.</strong> Enter or change the password over an HTTPS connection and restrict dashboard access to your management network. <a className={link} href="https://cheatsheetseries.owasp.org/cheatsheets/Transport_Layer_Security_Cheat_Sheet.html">OWASP TLS guidance</a></li>
          <li><strong>Keep the encryption key separate.</strong> Generate a random key in your secrets manager and supply it as <code>WW_SECRET_KEY</code> when the server starts. Keep the key out of Git and store any backup copy separately from database backups. By default, WallpaperWizard keeps a generated key in <code>data/secret.key</code> beside the database. <a className={link} href="https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html">OWASP secrets management</a></li>
          <li><strong>Protect the storage and service account.</strong> On Windows, use NTFS permissions to limit access to <code>data</code> and its backups to the WallpaperWizard service account and authorized admins. The running service needs access to the key to decrypt the password. <a className={link} href="https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/icacls">Microsoft file permissions</a></li>
          <li><strong>Limit SSH access to managed clients.</strong> Allow TCP 22 from the WallpaperWizard server’s IP, use a strong password dedicated to <code>{DEVICE_ADMIN}</code>, and verify devices before approving them. The shared password gives access to every managed client that uses it.</li>
        </ul>
        <h3 className="font-semibold text-slate-900">Switch or rotate the encryption key</h3>
        <ol className="list-decimal space-y-2 pl-5">
          <li>Configure the new <code>WW_SECRET_KEY</code> and restart WallpaperWizard. Retain the previous key separately for any older backups you still need to restore.</li>
          <li>Open <strong>Push Settings</strong> over HTTPS, re-enter the <code>{DEVICE_ADMIN}</code> password, and save it to encrypt it with the new key.</li>
          <li>Test a push on one approved device and check <strong>Last push</strong> before pushing to the fleet.</li>
        </ol>
      </Section>

      <Section id="troubleshoot" title="Troubleshoot discovery and pushes">
        <ul className={list}>
          <li><strong>Device missing from Network inventory.</strong> Confirm it is awake and its IP is in a configured range. The neighbor cache is most useful when the server and device are on the same subnet.</li>
          <li><strong>Windows PC missing from Discovered devices.</strong> Check TCP 22 from the server. Rerun Windows setup with the server’s IPv4 address to configure the scoped firewall rule.</li>
          <li><strong>MacBook missing from Discovered devices.</strong> Check Remote Login and TCP 22 from the server. Run the current MacBook setup command if needed.</li>
          <li><strong>Host key changed.</strong> Verify the device and new key with your administrator before approving the newly discovered record.</li>
          <li><strong>Authentication or account check failed.</strong> Verify the saved password, confirm that the local ithelpdesk account has administrator privileges, and check that it can sign in over SSH.</li>
          <li><strong>MacBook wallpaper did not apply.</strong> Sign in to its desktop and allow System Events if prompted. Then retry the push or wait for the next cycle.</li>
        </ul>
        <p><a className={link} href="https://support.apple.com/guide/mac-help/allow-a-remote-computer-to-access-your-mac-mchlp1066/mac">Apple Remote Login guide</a>{' · '}<a className={link} href="https://learn.microsoft.com/en-us/windows-server/administration/openssh/openssh-server-configuration">Microsoft OpenSSH configuration</a></p>
      </Section>
    </Article>
  );
}
