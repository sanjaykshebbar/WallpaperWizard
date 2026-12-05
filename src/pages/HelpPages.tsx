import { useEffect, type ReactNode } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, CircleAlert, KeyRound, Laptop, Server } from 'lucide-react';
import { Link, useLocation, useOutletContext } from 'react-router-dom';
import { version } from '../../package.json';
import type { SetupDownloadUrls } from '../types';
import { DEVICE_ADMIN } from '../shared/deviceAccount';
import { macSetupCommand, windowsSetupCommand } from '../shared/setupCommands';

const link = 'text-blue-700 underline underline-offset-2 hover:no-underline';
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
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-4 space-y-3 border-t border-slate-200 pt-5 first:border-t-0 first:pt-0">
      <h2 id={`${id}-heading`} className="text-lg font-semibold leading-snug text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

export function ChangeLog() {
  return (
    <Article>
      <p className="font-medium text-slate-900">Installed version <code>v{version}</code></p>
      <Section id="recent-updates" title="Updates since v1.6.0">
        <div className="divide-y divide-slate-100">
          <div className="grid gap-2 pb-4 sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-4">
            <time dateTime="2026-12-05" className="font-medium tabular-nums text-slate-500">5 Dec 2026</time>
            <ul className="space-y-3">
              <li><strong>OpenSSH from WallpaperWizard.</strong> Windows setup can install a matching Microsoft CAB served over the LAN, with an offline-only option. <Link className={link} to="/admin/documentation#windows-openssh">Stage a package</Link></li>
              <li><strong>Windows push reliability.</strong> The server sends the script over SSH input to avoid the Windows command-line length limit.</li>
              <li><strong>SSH on multi-interface servers.</strong> WallpaperWizard checks which local interface reaches the device before starting SSH authentication.</li>
              <li><strong>Windows setup applies the wallpaper lock.</strong> The command applies the policy immediately when the client has a managed image, or queues it for the first push. <Link className={link} to="/admin/documentation#wallpaper-lock-preview">Verify the lock</Link></li>
              <li><strong>Public Scripts page.</strong> Device users can copy the Windows and MacBook setup commands without a dashboard account. <Link className={link} to="/script">Open Scripts</Link></li>
              <li><strong>Documentation.</strong> The new delivery diagram traces discovery, upload and client responses. The credential guide covers storage, rotation and disposal. <Link className={link} to="/admin/documentation">View documentation</Link></li>
            </ul>
          </div>
          <div className="grid gap-2 pt-4 sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-4">
            <time dateTime="2026-12-04" className="font-medium tabular-nums text-slate-500">4 Dec 2026</time>
            <ul className="space-y-3">
              <li><strong>Windows wallpaper policy.</strong> The opt-in lock prevents desktop background changes through Personalization and uses a protected image that WallpaperWizard updates. <Link className={link} to="/admin/documentation#wallpaper-lock-preview">Enable the policy</Link></li>
              <li><strong>Credential safeguards.</strong> Push Settings links directly to guidance for protecting the shared device password. <Link className={link} to="/admin/documentation#safeguard-device-password">Review the safeguards</Link></li>
            </ul>
          </div>
        </div>
      </Section>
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
        <p><time dateTime="2026-12-05" className="font-medium text-slate-500">5 Dec 2026</time></p>
        <p>Windows setup selects a matching OpenSSH Server CAB based on the Windows build and architecture. When a CAB is available, setup installs it with Windows servicing and skips Windows Update. Add <code>-OfflineOnly</code> to require a local package. <Link className={link} to="/admin/documentation#windows-openssh">Stage the Microsoft package</Link></p>
      </Section>
      <Section id="script-windows-policy" title="Windows desktop wallpaper policy">
        <p><time dateTime="2026-12-04" className="font-medium text-slate-500">4 Dec 2026</time></p>
        <p>The command from Push Settings verifies and stages the policy script. It applies the lock immediately when a managed image exists, or queues it for the first push. The standalone script supports setup and rollback. <Link className={link} to="/admin/documentation#wallpaper-lock-preview">Enable or remove the Windows lock</Link></p>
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

const deliverySteps = [
  { title: 'Discover the client', detail: 'The worker opens SSH on TCP 22 after probing the configured range.' },
  { title: 'Return the device identity', detail: 'The SSH banner and public host key let the server recognize the client before authentication.', response: true },
  { title: 'Approve and authenticate', detail: 'After dashboard approval, the worker matches the pinned host key before sending the ithelpdesk password. It then verifies the local administrator account and client platform.' },
  { title: 'Transfer and apply the wallpaper', detail: 'The worker checks the client’s image by SHA-256. It uploads a missing or changed image over SFTP, then requests application.' },
  { title: 'Report the result', detail: 'SSH returns command output and exit status. The server records the outcome under Last push.', response: true },
];

function WallpaperDeliveryFlow() {
  return (
    <figure id="wallpaper-delivery-flow" className="rounded-xl border border-slate-200 bg-white">
      <figcaption className="grid grid-cols-2 gap-3 rounded-t-xl border-b border-slate-200 bg-slate-50 px-4 py-4 text-xs font-semibold text-slate-900 sm:px-6 sm:text-sm">
        <span className="flex items-center gap-2"><Server className="h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" /> <span><span className="sr-only sm:not-sr-only">WallpaperWizard </span>server</span></span>
        <span className="flex items-center justify-end gap-2 text-right">Windows PC or MacBook <Laptop className="h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" /></span>
      </figcaption>
      <ol className="divide-y divide-slate-100 px-4 sm:px-6">
        {deliverySteps.map(({ title, detail, response }) => {
          const Arrow = response ? ArrowLeft : ArrowRight;
          return (
            <li key={title} className="py-3 sm:py-4">
              <div className={`relative flex min-h-6 items-center justify-center text-center ${response ? 'text-emerald-700' : 'text-blue-700'}`}>
                <span className="absolute inset-x-0 top-1/2 border-t border-current opacity-45" aria-hidden="true" />
                <Arrow className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 bg-white ${response ? 'left-0' : 'right-0'}`} aria-hidden="true" />
                <span className="sr-only">{response ? 'Client to server. ' : 'Server to client. '}</span>
                <strong className="relative mx-5 bg-white px-2 text-xs sm:px-3 sm:text-sm">{title}</strong>
              </div>
              <p className="mx-auto mt-1 max-w-[64ch] text-center text-xs leading-relaxed text-slate-700 sm:text-sm">{detail}</p>
            </li>
          );
        })}
      </ol>
      <details className="rounded-b-xl border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-6">
        <summary className="cursor-pointer font-semibold text-slate-900">How each client applies and reports the wallpaper</summary>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2 sm:gap-6">
          <div>
            <dt className="font-semibold text-slate-900">Windows</dt>
            <dd>A scheduled task runs in the desktop session. With nobody signed in, Windows queues it for the next sign-in. The push result confirms that the task was started or queued.</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-900">MacBook</dt>
            <dd>System Events applies the image in the active desktop session. With nobody signed in, the worker retries on a later cycle. Approve any Automation prompt on the Mac.</dd>
          </div>
        </dl>
      </details>
    </figure>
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
    ['reserve-server-ip', 'Reserve the server’s LAN IP'],
    ['windows-openssh', 'Install Windows OpenSSH from WallpaperWizard'],
    ['discover-devices', 'Discover and approve devices'],
    ['assign-wallpapers', 'Assign and schedule wallpapers'],
    ['wallpaper-lock-preview', 'Wallpaper locks'],
    ['manage-access', 'Manage access and server data'],
    ['safeguard-device-password', 'Safeguard the device password'],
    ['troubleshoot', 'Troubleshoot discovery and pushes']
  ];
  const contents = (
    <ul className="mt-2 grid gap-x-3 sm:grid-cols-2 xl:grid-cols-1">
      {sections.map(([id, title]) => <li key={id}><a href={`#${id}`} aria-current={hash === `#${id}` ? 'location' : undefined} className={`block rounded-md px-2 py-1.5 text-xs font-medium hover:bg-blue-50 hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-blue-600 sm:text-sm ${hash === `#${id}` ? 'bg-blue-50 text-blue-700' : 'text-slate-700'}`}>{title}</a></li>)}
    </ul>
  );

  return (
    <div className="mx-auto max-w-6xl text-sm leading-relaxed text-slate-700">
      <header className="rounded-xl border border-blue-100 bg-blue-50 px-5 py-6 sm:px-8 sm:py-8">
        <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-4xl">Manage desktop wallpapers</h2>
        <p className="mt-2 max-w-[66ch] text-blue-900">Set up Windows PCs and MacBooks, approve their SSH identities, and manage wallpaper assignments from one dashboard.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <a href="#setup-devices" className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 font-semibold text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">Set up a device <ArrowDown className="h-4 w-4" aria-hidden="true" /></a>
          <a href="#safeguard-device-password" className="inline-flex items-center gap-2 rounded-lg border border-blue-100 bg-white px-3.5 py-2 font-semibold text-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"><KeyRound className="h-4 w-4" aria-hidden="true" /> Credential security</a>
        </div>
      </header>
      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_13rem]">
        <aside className="min-w-0 xl:col-start-2 xl:row-start-1">
          <nav aria-label="On this page" className="rounded-xl border border-slate-200 bg-white p-4 xl:sticky xl:top-4">
            <details className="xl:hidden">
              <summary className="cursor-pointer font-semibold text-slate-900">On this page</summary>
              {contents}
            </details>
            <div className="hidden xl:block">
              <h2 className="font-semibold text-slate-900">On this page</h2>
              {contents}
            </div>
          </nav>
        </aside>
        <article className="min-w-0 space-y-9 rounded-xl border border-slate-200 bg-white p-4 [overflow-wrap:anywhere] sm:p-8 xl:col-start-1 xl:row-start-1 [&_section>ol]:max-w-[74ch] [&_section>p]:max-w-[74ch] [&_section>ul]:max-w-[74ch]">

          <Section id="how-it-works" title="How WallpaperWizard works">
            <p>For quicker discovery, run the <a className={link} href="#setup-devices">Windows or MacBook setup script</a> on each client before selecting <strong>Devices → Scan now</strong>. Add the client addresses or subnets in <strong>Push Settings</strong>. Setup enables SSH so WallpaperWizard can find the clients in those ranges and list them under <strong>Discovered devices</strong> for approval.</p>
            <WallpaperDeliveryFlow />
            <p><strong>Network inventory</strong> combines ping replies and the server’s local neighbor cache. It shows the IP address, hostname, MAC address and likely operating system when available. Cached entries can include devices that have gone offline.</p>
          </Section>

          <Section id="setup-devices" title="Set up Windows PCs and MacBooks">
            <ol className="list-decimal space-y-3 pl-5">
              <li><a className={link} href="#reserve-server-ip">Reserve the server’s LAN IP</a> before sharing setup commands.</li>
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

          <Section id="reserve-server-ip" title="Reserve the server’s LAN IP">
            <p>Before enrolling clients, use your router or DHCP server to reserve the WallpaperWizard server’s LAN IPv4 address for the MAC address of the network adapter that reaches those clients. Wi-Fi and Ethernet have separate MAC addresses. Share the <code>/script</code> URL using the reserved address and your usual port. <a className={link} href="https://learn.microsoft.com/en-us/windows-server/networking/technologies/dhcp/dhcp-scopes#reservations">Microsoft DHCP reservation guidance</a></p>
            <h3 className="font-semibold text-slate-900">If DHCP gives the server a different address</h3>
            <ul className={list}>
              <li><strong>Old links and commands can break.</strong> Dashboard bookmarks, shared <code>/script</code> links, and copied commands can still point to the old address. A client using an old command may fail to download its setup script or macOS profile.</li>
              <li><strong>Windows discovery and pushes can time out.</strong> The client’s <code>WallpaperWizard-SSH-TCP</code> firewall rule allows TCP 22 from the server address supplied during setup. A new source address can be blocked even when the dashboard opens at its new address. <a className={link} href="https://learn.microsoft.com/en-us/troubleshoot/windows-server/system-management-components/troubleshoot-openssh-windows-firewall-port22">Microsoft OpenSSH firewall guidance</a></li>
            </ul>
            <h3 className="font-semibold text-slate-900">Recover after an address change</h3>
            <p>Open the dashboard at the new address and share the updated <code>/script</code> link. Rerun the Windows setup command with the IPv4 address the server uses to reach the client. This updates the existing SSH firewall rule. Then scan again and retry the push.</p>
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
              <li>Run the current Windows command from <strong>Push Settings</strong> in elevated PowerShell, including on clients set up with an earlier command. When the client already has a managed image, setup applies the lock immediately. Otherwise, approve the client and push a wallpaper to apply the queued policy.</li>
              <li>Sign out and back in as a standard user. Confirm the managed wallpaper is visible and the Background controls in Personalization are disabled.</li>
            </ol>
            <p>For standalone setup or rollback, {setupScripts?.windowsPolicy ? <a className={link} href={setupScripts.windowsPolicy} download>download the Windows policy script</a> : 'download the Windows policy script'} and review it. From the download folder in elevated Windows PowerShell, run <code>Unblock-File .\lock-wallpaper-windows.ps1</code>, then <code>powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\lock-wallpaper-windows.ps1</code>. Add <code>-Unlock</code> to remove the settings or cancel a queued lock, then sign in again.</p>
            <p>Review any Group Policy or MDM wallpaper settings that conflict with the local lock. Local administrators can override local policies.</p>
          </Section>

          <Section id="manage-access" title="Manage access and server data">
            <ul className={list}>
              <li>Superadmins manage users, device approvals, push settings, IP restrictions, and the audit log. Editors can manage wallpapers and request pushes to approved devices.</li>
              <li>In <strong>Account &amp; Security</strong>, enable two-factor authentication if required. <strong>Access Restrictions</strong> controls which IPs can access the dashboard.</li>
              <li>Back up the server’s <code>data</code> directory or the <code>wallpaperwizard-data</code> Docker volume. It contains the database and uploaded images.</li>
            </ul>
          </Section>

          <Section id="safeguard-device-password" title="Safeguard the device password">
            <p>The server keeps one shared <code>{DEVICE_ADMIN}</code> password so scheduled and manual pushes can sign in to approved clients over SSH. SSH password authentication requires the original secret, so WallpaperWizard encrypts this credential for retrieval. The dashboard’s own sign-in passwords use salted <code>scrypt</code> hashes for verification.</p>
            <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50 px-4">
              <div className="grid gap-1 py-3 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-4">
                <dt className="font-semibold text-slate-900">At rest</dt>
                <dd><code>data/db.json</code> stores <code>push.passwordEnc</code> using <strong>AES-256-GCM</strong>. Each save uses a fresh random 12-byte nonce. The authentication tag lets the server detect changes to the encrypted record.</dd>
              </div>
              <div className="grid gap-1 py-3 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-4">
                <dt className="font-semibold text-slate-900">Encryption key</dt>
                <dd>By default, the server generates a 32-byte key and keeps it beside the database in <code>data/secret.key</code>. When <code>WW_SECRET_KEY</code> is configured, the server derives the active key from that value using SHA-256. Supply a high-entropy random value from your secrets manager.</dd>
              </div>
              <div className="grid gap-1 py-3 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-4">
                <dt className="font-semibold text-slate-900">During a push</dt>
                <dd>The password is decrypted in server memory. The worker sends it inside the encrypted SSH session after verifying the pinned host key. On macOS the worker also uses it for <code>sudo</code> inside that session.</dd>
              </div>
              <div className="grid gap-1 py-3 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-4">
                <dt className="font-semibold text-slate-900">Dashboard access</dt>
                <dd>Only superadmins can save the password. Push Settings returns a saved-password indicator, and the audit log records that a password was updated. Leaving the field blank keeps the current value.</dd>
              </div>
            </dl>
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
              <CircleAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div>
                <h3 className="font-semibold">What the encryption protects</h3>
                <p className="mt-1">A stolen database copy stays protected when the key is strong and kept separately. A copy of both the database and the default key lets someone recover the password. Access to the running server can also expose it, and exposure affects every client using that shared credential.</p>
              </div>
            </div>

            <h3 className="!mt-6 font-semibold text-slate-900">Protect the dashboard and server</h3>
            <ul className={list}>
              <li>Use HTTPS with a trusted certificate when entering the password. Restrict dashboard access to your management network. <a className={link} href="https://cheatsheetseries.owasp.org/cheatsheets/Transport_Layer_Security_Cheat_Sheet.html">OWASP TLS guidance</a></li>
              <li>Inject <code>WW_SECRET_KEY</code> at startup. Keep the key out of Git and store recovery copies separately from encrypted database backups. <a className={link} href="https://cheatsheetseries.owasp.org/cheatsheets/Key_Management_Cheat_Sheet.html">OWASP key management</a></li>
              <li>Use filesystem permissions to restrict the data directory and backups to the service account and authorized administrators. Limit access to the server process and crash dumps.</li>
              <li>Use a dedicated, strong <code>{DEVICE_ADMIN}</code> password. Restrict client TCP 22 to the WallpaperWizard server and verify the client’s host key before approving it.</li>
            </ul>

            <h3 className="!mt-6 font-semibold text-slate-900">Rotate the device password or encryption key</h3>
            <p>When replacing the device password, update it on the managed clients and save the new value in <strong>Push Settings</strong> over HTTPS. Push to one approved device and check <strong>Last push</strong> before resuming fleet-wide pushes.</p>
            <p>To rotate the key, configure a fresh <code>WW_SECRET_KEY</code>, restart WallpaperWizard and re-enter the current device password. Saving it encrypts the value under the new key. Keep the old key separately for any retained backups that still require it.</p>

            <h3 className="!mt-6 font-semibold text-slate-900">Dispose of a retired credential</h3>
            <ol className="list-decimal space-y-2 pl-5">
              <li><strong>Revoke access on the clients.</strong> Rotate the password on all affected devices, or disable the dedicated account where it is being retired.</li>
              <li><strong>Remove the stored value.</strong> A replacement password overwrites the active encrypted record. To remove it entirely while retaining app data, a server administrator can stop WallpaperWizard, take a protected backup, set <code>push.passwordEnc</code> to <code>null</code> in <code>data/db.json</code>, and restart. Verify that <strong>Push Settings</strong> shows no saved password.</li>
              <li><strong>Retire older copies.</strong> Account for backups, volume snapshots and temporary copies according to your retention policy. Destroy retired keys after the last required backup has expired. After restoring an older database, enter the current device password before resuming pushes. <a className={link} href="https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html">OWASP secrets lifecycle</a></li>
            </ol>
          </Section>

          <Section id="troubleshoot" title="Troubleshoot discovery and pushes">
            <ul className={list}>
              <li><strong>Device missing from Network inventory.</strong> Confirm it is awake and its IP is in a configured range. The neighbor cache is most useful when the server and device are on the same subnet.</li>
              <li><strong>Windows PC missing or SSH times out.</strong> Check TCP 22, OpenSSH Server, and the client’s scoped firewall rule. If Ethernet and Wi-Fi share the client subnet, WallpaperWizard checks both server interfaces for an SSH response before signing in. If the server moved, <a className={link} href="#reserve-server-ip">recover after a server IP change</a>.</li>
              <li><strong>MacBook missing from Discovered devices.</strong> Check Remote Login and TCP 22 from the server. Run the current MacBook setup command if needed.</li>
              <li><strong>Host key changed.</strong> Verify the device and new key with your administrator before approving the newly discovered record.</li>
              <li><strong>Authentication or account check failed.</strong> Verify the saved password, confirm that the local ithelpdesk account has administrator privileges, and check that it can sign in over SSH.</li>
              <li><strong>MacBook wallpaper did not apply.</strong> Sign in to its desktop and allow System Events if prompted. Then retry the push or wait for the next cycle.</li>
            </ul>
            <p><a className={link} href="https://support.apple.com/guide/mac-help/allow-a-remote-computer-to-access-your-mac-mchlp1066/mac">Apple Remote Login guide</a>{' · '}<a className={link} href="https://learn.microsoft.com/en-us/windows-server/administration/openssh/openssh-server-configuration">Microsoft OpenSSH configuration</a></p>
          </Section>
        </article>
      </div>
    </div>
  );
}
