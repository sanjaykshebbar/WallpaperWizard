/**
 * Agentless device discovery and wallpaper push over SSH.
 *
 * Windows: OpenSSH Server (built into Windows 10/11, enable via Settings or GPO).
 * macOS:   Remote Login (System Settings > General > Sharing).
 * Nothing is installed on the device except the wallpaper image and, on
 * Windows, a scheduled task that applies it in the signed-in user's session.
 */

import net from "net";
import crypto from "crypto";
import os from "node:os";
import { Client } from "ssh2";
import { isMacBook, type ManagedDeviceOs } from "./src/shared/deviceDiscovery";
import { DEVICE_ADMIN } from "./src/shared/deviceAccount";
import { ipMatchesEntry } from "./src/shared/ipMatch";

const CONNECT_TIMEOUT_MS = 10_000;

/** True if a TCP connection to ip:port completes — used as a lightweight OS hint for non-SSH hosts. */
export function portOpen(ip: string, port: number, timeoutMs = 1200): Promise<boolean> {
  return new Promise(resolve => {
    const socket = net.connect({ host: ip, port });
    const done = (v: boolean) => { socket.destroy(); resolve(v); };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.on("connect", () => done(true));
    socket.on("error", () => done(false));
  });
}

function sshLocalAddresses(ip: string): string[] {
  return Object.values(os.networkInterfaces()).flat()
    .flatMap(info => info && !info.internal && info.family === "IPv4" && info.cidr && ipMatchesEntry(ip, info.cidr)
      ? [info.address]
      : []);
}

/** Select a source by reading the SSH banner before any SSH authentication. */
export function probeSshEndpoint(
  ip: string,
  timeoutMs = 1500,
  port = 22,
  localAddresses = sshLocalAddresses(ip),
): Promise<{ banner: string; localAddress?: string } | null> {
  return new Promise(resolve => {
    // Keep normal routing unless multiple interfaces cover the client's LAN.
    const sources = localAddresses.length > 1 ? [...localAddresses, undefined] : [undefined];
    const sockets: net.Socket[] = [];
    let remaining = sources.length;
    const deadline = setTimeout(() => done(null), timeoutMs);
    function done(value: { banner: string; localAddress?: string } | null) {
      clearTimeout(deadline);
      for (const socket of sockets) socket.destroy();
      resolve(value);
    }
    for (const localAddress of sources) {
      const socket = net.connect({ host: ip, port, localAddress });
      sockets.push(socket);
      let buf = "";
      socket.on("error", () => socket.destroy());
      socket.once("close", () => {
        if (--remaining === 0) done(null);
      });
      socket.on("data", chunk => {
        buf += chunk.toString("latin1");
        const line = buf.split(/\r?\n/).slice(0, -1).find(l => l.startsWith("SSH-"));
        if (line) done({ banner: line.trim().slice(0, 200), localAddress: socket.localAddress });
        else if (buf.length > 4096) socket.destroy();
      });
    }
  });
}

export async function probeBanner(ip: string, timeoutMs = 1500, port = 22): Promise<string | null> {
  return (await probeSshEndpoint(ip, timeoutMs, port))?.banner ?? null;
}

function fingerprint(key: Buffer): { id: string; sha256: string } {
  const digest = crypto.createHash("sha256").update(key).digest();
  return { id: digest.toString("hex").slice(0, 32), sha256: `SHA256:${digest.toString("base64").replace(/=+$/, "")}` };
}

/** Completes the SSH key exchange only (no login, no password sent) to learn the host-key fingerprint. */
export function fetchHostFingerprint(ip: string, localAddress?: string): Promise<ReturnType<typeof fingerprint> | null> {
  return new Promise(resolve => {
    const client = new Client();
    let fp: ReturnType<typeof fingerprint> | null = null;
    const finish = () => {
      client.end();
      resolve(fp);
    };
    client.on("error", finish);
    client.on("close", finish);
    client.connect({
      host: ip,
      port: 22,
      localAddress,
      username: "wallpaperwizard-probe",
      readyTimeout: CONNECT_TIMEOUT_MS,
      hostVerifier: (key: Buffer) => {
        fp = fingerprint(key);
        return false; // abort before authentication
      }
    });
  });
}

/**
 * Opens an authenticated session, refusing any host whose key does not match
 * the pinned fingerprint, so the password is never sent to an impostor.
 */
function connect(ip: string, expectedFp: string, username: string, password: string, localAddress?: string): Promise<Client> {
  return new Promise((resolve, reject) => {
    const client = new Client();
    let keyMismatch = false;
    let stage = "connecting to TCP port 22";
    client.on("connect", () => { stage = "negotiating the SSH handshake"; });
    client.on("handshake", () => { stage = "waiting for SSH authentication"; });
    client.on("ready", () => resolve(client));
    client.on("error", err => {
      if (keyMismatch) {
        reject(new Error("Host key changed since discovery; remove the device and rescan to trust it again."));
      } else if ("level" in err && err.level === "client-timeout") {
        const source = localAddress ? ` from ${localAddress}` : "";
        reject(new Error(`SSH timed out while ${stage} on ${ip}${source}.`));
      } else {
        reject(err);
      }
    });
    client.on("close", () => reject(new Error(`SSH connection to ${ip} closed while ${stage}.`)));
    client.on("keyboard-interactive", (_name, _instr, _lang, prompts, reply) => reply(prompts.map(() => password)));
    client.connect({
      host: ip,
      port: 22,
      localAddress,
      username,
      password,
      tryKeyboard: true, // macOS sshd often offers keyboard-interactive instead of password
      readyTimeout: CONNECT_TIMEOUT_MS,
      hostVerifier: (key: Buffer) => {
        keyMismatch = fingerprint(key).sha256 !== expectedFp;
        return !keyMismatch;
      }
    });
  });
}

function exec(client: Client, command: string, stdin?: string): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    client.exec(command, (err, stream) => {
      if (err) return reject(err);
      let stdout = "";
      let stderr = "";
      stream.on("data", (d: Buffer) => (stdout += d.toString()));
      stream.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
      stream.on("close", (code: number) => resolve({ code: code ?? 0, stdout: stdout.trim(), stderr: stderr.trim() }));
      if (stdin !== undefined) stream.end(stdin);
    });
  });
}

function upload(client: Client, remotePath: string, data: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    client.sftp((err, sftp) => {
      if (err) return reject(err);
      sftp.writeFile(remotePath, data, writeErr => {
        sftp.end();
        writeErr ? reject(writeErr) : resolve();
      });
    });
  });
}

/** Runs a PowerShell script without any quoting issues, whichever shell sshd launches (cmd or PowerShell). */
function powershell(script: string): string {
  return `powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand ${Buffer.from(script, "utf16le").toString("base64")}`;
}

const WIN_DIR = "C:\\ProgramData\\WallpaperWizard";
const MAC_DIR = "/Users/Shared/WallpaperWizard";

const windowsAdminCheck = powershell(`$ErrorActionPreference = 'Stop'
$local = Get-LocalUser -Name '${DEVICE_ADMIN}'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if (-not $local.Enabled -or $identity.User.Value -ne $local.SID.Value -or
    -not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { exit 1 }
Write-Output 'WW_LOCAL_ADMIN'`);

// Windows OpenSSH can launch cmd.exe, whose command line cannot hold the full wallpaper script.
const windowsApplyCommand = powershell(`$ErrorActionPreference = 'Stop'
$reader = [IO.StreamReader]::new([Console]::OpenStandardInput())
& ([scriptblock]::Create($reader.ReadToEnd()))`);

const macAdminCheck = `local_uid=$(/usr/bin/dscl /Local/Default -read /Users/${DEVICE_ADMIN} UniqueID | /usr/bin/awk '$1 == "UniqueID:" { print $2 }')
[ -n "$local_uid" ] && [ "$local_uid" != 0 ] && [ "$(/usr/bin/id -u)" = "$local_uid" ] &&
  [ "$(/usr/bin/id -un)" = "${DEVICE_ADMIN}" ] &&
  /usr/bin/id -Gn | /usr/bin/grep -qw admin && printf 'WW_LOCAL_ADMIN\\n'`;

export function windowsApplyScript(imagePath: string, imageHash: string): string {
  // The task runs as whoever is signed in (BUILTIN\Users, S-1-5-32-545), at once and at every logon,
  // because wallpaper is per-user and an SSH session cannot reach the user's desktop directly.
  return `$ErrorActionPreference = 'Stop'
$source = '${imagePath}'
$managedImage = Join-Path $env:ProgramFiles 'WallpaperWizard\\WallpaperWizard.jpg'
$sourceHash = "$managedImage.sha256"
if (-not (Test-Path -LiteralPath $managedImage -PathType Leaf) -or
    -not (Test-Path -LiteralPath $sourceHash -PathType Leaf) -or
    (Get-Content -LiteralPath $sourceHash -Raw) -ne '${imageHash.toUpperCase()}') {
  New-Item -ItemType Directory -Path (Split-Path -Parent $managedImage) -Force | Out-Null
  $staged = "$managedImage.$([Guid]::NewGuid().ToString('N')).tmp"
  try {
    Add-Type -AssemblyName System.Drawing
    $picture = [Drawing.Image]::FromFile($source)
    try {
      if ($picture.RawFormat.Guid -eq [Drawing.Imaging.ImageFormat]::Jpeg.Guid) {
        Copy-Item -LiteralPath $source -Destination $staged
      } else {
        $picture.Save($staged, [Drawing.Imaging.ImageFormat]::Jpeg)
      }
    } finally {
      $picture.Dispose()
    }
    if (Test-Path -LiteralPath $sourceHash) { Remove-Item -LiteralPath $sourceHash }
    if (Test-Path -LiteralPath $managedImage) {
      [IO.File]::Replace($staged, $managedImage, [NullString]::Value)
    } else {
      [IO.File]::Move($staged, $managedImage)
    }
    Set-Content -LiteralPath $sourceHash -Value '${imageHash.toUpperCase()}' -Encoding ASCII -NoNewline
  } finally {
    if (Test-Path -LiteralPath $staged) { Remove-Item -LiteralPath $staged }
  }
}
$pendingPolicy = Join-Path (Split-Path -Parent $managedImage) 'pending-wallpaper-lock.ps1'
if (Test-Path -LiteralPath $pendingPolicy -PathType Leaf) {
  try {
    & ([scriptblock]::Create([IO.File]::ReadAllText($pendingPolicy)))
    Remove-Item -LiteralPath $pendingPolicy -Force
  } catch {
    [Console]::Error.WriteLine("Could not apply the queued Windows wallpaper lock. $($_.Exception.Message)")
    exit 1
  }
}
$setter = '${WIN_DIR}\\set-wallpaper.ps1'
@'
$ErrorActionPreference = 'Stop'
$source = '${imagePath}'
$folder = Join-Path $env:USERPROFILE '.wallpaper'
$directory = New-Item -ItemType Directory -Path $folder -Force
$directory.Attributes = $directory.Attributes -bor [IO.FileAttributes]::Hidden
$image = Join-Path $folder ([IO.Path]::GetFileName($source))
if (-not (Test-Path -LiteralPath $image -PathType Leaf) -or (Get-FileHash -LiteralPath $image).Hash -ne '${imageHash}') {
  Copy-Item -LiteralPath $source -Destination $image -Force
}
Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public class WWSpi { [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int SystemParametersInfo(int a, int b, string c, int d); }'
Set-ItemProperty -Path 'HKCU:\\Control Panel\\Desktop' -Name WallpaperStyle -Value '10'
Set-ItemProperty -Path 'HKCU:\\Control Panel\\Desktop' -Name TileWallpaper -Value '0'
$managedImage = Join-Path $env:ProgramFiles 'WallpaperWizard\\WallpaperWizard.jpg'
$policyKey = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\System'
$enforced = Get-ItemProperty -LiteralPath $policyKey -Name 'Wallpaper' -ErrorAction SilentlyContinue
if ($enforced.Wallpaper -eq $managedImage) { $image = $managedImage }
if ([WWSpi]::SystemParametersInfo(20, 0, $image, 3) -eq 0) { throw 'Could not set the desktop wallpaper.' }
'@ | Set-Content -Path $setter -Encoding UTF8
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File \`"$setter\`""
$trigger = New-ScheduledTaskTrigger -AtLogOn
$principal = New-ScheduledTaskPrincipal -GroupId 'S-1-5-32-545' -RunLevel Limited
Register-ScheduledTask -TaskName 'WallpaperWizard' -Action $action -Trigger $trigger -Principal $principal -Force | Out-Null
Start-ScheduledTask -TaskName 'WallpaperWizard'
$user = (Get-CimInstance Win32_ComputerSystem).UserName
if ($user) { "APPLIED:$user" } else { 'PENDING_LOGON' }`;
}

function windowsCachedWallpaper(imageName: string, imageHash: string): string {
  return powershell(`$ErrorActionPreference = 'Stop'
if (Test-Path -LiteralPath '${WIN_DIR}' -PathType Container) {
  foreach ($file in (Get-ChildItem -LiteralPath '${WIN_DIR}' -File)) {
    if ($file.Name -ne '${imageName}' -and $file.Name -notlike 'wallpaper-*') { continue }
    if ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
    if ((Get-FileHash -LiteralPath $file.FullName).Hash -eq '${imageHash}') {
      Write-Output $file.Name
      break
    }
  }
}`);
}

export function macApplyScript(imagePath: string): string {
  // Wallpaper belongs to the console user; launchctl asuser needs root, hence sudo (password on stdin).
  return `U=$(stat -f %Su /dev/console)
if [ -z "$U" ] || [ "$U" = root ] || [ "$U" = loginwindow ]; then echo PENDING_LOGON; exit 0; fi
sudo -S -p '' launchctl asuser "$(id -u "$U")" sudo -u "$U" osascript -e 'on run argv' -e 'set wallpaperFile to POSIX file (item 1 of argv)' -e 'tell application "System Events" to tell every desktop to set picture to wallpaperFile' -e 'end run' ${shellQuote(imagePath)} && echo "APPLIED:$U"`;
}

function shellQuote(value: string): string {
  return "'" + value.replaceAll("'", "'\\''") + "'";
}

/** Home-relative path used by the macOS desktop profile. */
export const MAC_PROFILE_WALLPAPER = "~/.wallpaper/WallpaperWizard.jpg";
const LEGACY_MAC_PROFILE_WALLPAPER = "/Library/Desktop Pictures/WallpaperWizard.jpg";

/** Checks and materializes the cached wallpaper as the desktop user. */
export function publishProfileWallpaper(imagePath: string, imageHash: string, useUpload = false): string {
  const imageName = imagePath.slice(imagePath.lastIndexOf("/") + 1);
  const profileName = MAC_PROFILE_WALLPAPER.slice(MAC_PROFILE_WALLPAPER.lastIndexOf("/") + 1);
  const copy = `set -eu
dir="$1/.wallpaper"
version="$dir/$3"
profile="$dir/$4"
hash="$5"
matches() {
  [ -f "$1" ] && [ "$(/usr/bin/shasum -a 256 < "$1" | /usr/bin/cut -d ' ' -f 1)" = "$hash" ]
}
copy_image() {
  temp=$(/usr/bin/mktemp "$dir/.wallpaper.XXXXXX")
  trap '/bin/rm -f "$temp"' EXIT
  /bin/cp "$1" "$temp"
  /bin/mv -fh "$temp" "$2"
  trap - EXIT
}
if matches "$version"; then
  if ! matches "$profile"; then copy_image "$version" "$profile"; fi
elif matches "$profile"; then
  printf "%s\\n" "$profile"
  exit 0
elif [ "$6" = 1 ]; then
  if ! matches "$2"; then echo 'Uploaded wallpaper checksum differs.' >&2; exit 1; fi
  /bin/mkdir -p -m 700 "$dir"
  copy_image "$2" "$version"
  copy_image "$2" "$profile"
else
  echo NEEDS_UPLOAD
  exit 0
fi
printf "%s\\n" "$dir/$3"`;
  return `U=$(/usr/bin/stat -f %Su /dev/console)
case "$U" in ""|root|loginwindow) echo PENDING_LOGON; exit 0;; esac
H=$(/usr/bin/dscl . -read "/Users/$U" NFSHomeDirectory | /usr/bin/sed -n 's/^NFSHomeDirectory: //p')
case "$H" in /*) ;; *) echo 'Could not resolve the desktop user home folder.' >&2; exit 1;; esac
sudo -S -p '' -u "$U" /bin/sh -c ${shellQuote(copy)} _ "$H" ${shellQuote(imagePath)} ${shellQuote(imageName)} ${shellQuote(profileName)} ${shellQuote(imageHash)} ${useUpload ? 1 : 0}`;
}

function refreshMacProfileWallpaper(imagePath: string, imageHash: string): string {
  // Preserve the previous profile path on Macs that already have that file.
  const refresh = `
set -e
if [ -f "$2" ] && [ ! -L "$2" ] && [ "$(/usr/bin/shasum -a 256 < "$2" | /usr/bin/cut -d ' ' -f 1)" != "$4" ]; then
  temp=$(/usr/bin/mktemp "\${2%/*}/.wallpaper.XXXXXX")
  trap '/bin/rm -f "$temp"' EXIT
  /usr/bin/sudo -u "$3" /bin/cat "$1" > "$temp"
  if [ "$(/usr/bin/shasum -a 256 < "$temp" | /usr/bin/cut -d ' ' -f 1)" != "$4" ]; then
    echo 'Cached wallpaper checksum differs.' >&2
    exit 1
  fi
  /usr/sbin/chown root:wheel "$temp"
  /bin/chmod 644 "$temp"
  /bin/mv -fh "$temp" "$2"
  trap - EXIT
fi
/usr/bin/killall WallpaperAgent Dock 2>/dev/null || true`;
  return `U=$(/usr/bin/stat -f %Su /dev/console)
case "$U" in ""|root|loginwindow) exit 0;; esac
sudo -S -p '' /bin/sh -c ${shellQuote(refresh)} _ ${shellQuote(imagePath)} ${shellQuote(LEGACY_MAC_PROFILE_WALLPAPER)} "$U" ${shellQuote(imageHash)}`;
}

// The console user's wallpaper store, across macOS versions. Locking it (root-owned + schg immutable)
// stops the user and their WindowServer from changing the wallpaper; only root/ithelpdesk can.
const WALLPAPER_STORES =
  '"$1/Library/Application Support/com.apple.wallpaper/Store/Index.plist" "$1/Library/Application Support/Dock/desktoppicture.db"';

/** Clears the wallpaper-store lock for the console user so a push can update it (paired with lockWallpaperStore). */
export function unlockWallpaperStore(): string {
  return `U=$(stat -f %Su /dev/console)
case "$U" in ""|root|loginwindow) exit 0;; esac
H=$(dscl . -read /Users/"$U" NFSHomeDirectory | sed -n 's/^NFSHomeDirectory: //p')
sudo -S -p '' /bin/sh -c 'for f in ${WALLPAPER_STORES}; do [ -e "$f" ] && { /usr/bin/chflags noschg "$f"; /usr/sbin/chown "$2":staff "$f"; /bin/chmod 600 "$f"; }; done' _ "$H" "$U"`;
}

/** Re-locks the console user's wallpaper store (root-owned, read-only, immutable) so only root/ithelpdesk can change it. */
export function lockWallpaperStore(): string {
  return `U=$(stat -f %Su /dev/console)
case "$U" in ""|root|loginwindow) exit 0;; esac
H=$(dscl . -read /Users/"$U" NFSHomeDirectory | sed -n 's/^NFSHomeDirectory: //p')
sudo -S -p '' /bin/sh -c 'for f in ${WALLPAPER_STORES}; do [ -e "$f" ] && { /usr/sbin/chown root:wheel "$f"; /bin/chmod 444 "$f"; /usr/bin/chflags schg "$f"; }; done' _ "$H"`;
}

export interface PushResult {
  ok: boolean;
  applied: boolean; // true when the wallpaper is set now or guaranteed at next sign-in
  os: "windows" | "macos" | "other";
  hostname: string | null;
  message: string;
}

/**
 * Connects, identifies the OS, uploads the image and applies it.
 * `image.name` must be a safe file name (it is embedded in remote scripts).
 */
export async function pushWallpaper(
  ip: string,
  expectedFp: string,
  password: string,
  image: { name: string; data: Buffer },
  expectedOs: ManagedDeviceOs
): Promise<PushResult> {
  if (!/^[a-zA-Z0-9._-]+$/.test(image.name)) throw new Error("Unsafe wallpaper file name.");
  const imageHash = crypto.createHash("sha256").update(image.data).digest("hex");
  const addresses = sshLocalAddresses(ip);
  let localAddress: string | undefined;
  if (addresses.length > 1) {
    const endpoint = await probeSshEndpoint(ip, 2500, 22, addresses);
    if (!endpoint) throw new Error(`No SSH response from ${ip}:22 via ${addresses.join(" or ")}. Check OpenSSH and the client's firewall rule.`);
    localAddress = endpoint.localAddress;
  }
  const client = await connect(ip, expectedFp, DEVICE_ADMIN, password, localAddress);
  try {
    const hostname = (await exec(client, "hostname")).stdout.split(/\r?\n/)[0] || null;
    // `uname` exists on macOS; on Windows it fails in both cmd and PowerShell
    const uname = (await exec(client, "uname -s")).stdout;
    const os = uname === "Darwin" ? "macos" : (await exec(client, powershell("$env:OS"))).stdout === "Windows_NT" ? "windows" : "other";

    if (os !== expectedOs) {
      return { ok: false, applied: false, os: "other", hostname, message: "Device OS differs from its discovery record." };
    }

    const identity = await exec(client, os === "windows" ? windowsAdminCheck : macAdminCheck);
    if (identity.code !== 0 || identity.stdout !== "WW_LOCAL_ADMIN") {
      return { ok: false, applied: false, os, hostname, message: `Wallpaper changes require the local ${DEVICE_ADMIN} administrator account.` };
    }

    if (os === "windows") {
      const cached = await exec(client, windowsCachedWallpaper(image.name, imageHash));
      if (cached.code !== 0) throw new Error(cached.stderr || "Could not check the Windows wallpaper cache.");
      if (cached.stdout && !/^wallpaper-[a-zA-Z0-9._-]+$/.test(cached.stdout) && cached.stdout !== image.name) {
        throw new Error("Windows reported an invalid cached wallpaper name.");
      }
      const imagePath = `${WIN_DIR}\\${cached.stdout || image.name}`;
      if (!cached.stdout) {
        const prepared = await exec(client, powershell(`$ErrorActionPreference = 'Stop'; New-Item -ItemType Directory -Force -Path '${WIN_DIR}' | Out-Null`));
        if (prepared.code !== 0) throw new Error(prepared.stderr || "Could not prepare the Windows wallpaper upload.");
        await upload(client, `/C:/ProgramData/WallpaperWizard/${image.name}`, image.data);
      }
      const res = await exec(client, windowsApplyCommand, windowsApplyScript(imagePath, imageHash));
      if (res.code !== 0 || !/APPLIED|PENDING_LOGON/.test(res.stdout)) {
        return { ok: false, applied: false, os, hostname, message: (res.stderr || res.stdout || `exit code ${res.code}`).slice(0, 300) };
      }
      if (!cached.stdout) {
        await exec(client, powershell(`Get-ChildItem -LiteralPath '${WIN_DIR}' -File -Filter 'wallpaper-*' |
  Where-Object { $_.Name -ne '${image.name}' } | Remove-Item -ErrorAction SilentlyContinue`)).catch(() => {});
      }
      const message = res.stdout.includes("PENDING_LOGON")
        ? cached.stdout ? "Cached wallpaper will apply at next sign-in." : "Uploaded wallpaper will apply at next sign-in."
        : `${cached.stdout ? "Reapplied cached wallpaper" : "Applied wallpaper"} for ${res.stdout.split("APPLIED:")[1]}`;
      return { ok: true, applied: true, os, hostname, message };
    }

    if (os === "macos") {
      const model = await exec(client, `/usr/sbin/system_profiler SPHardwareDataType -xml | /usr/bin/xmllint --nonet --xpath 'string((//key[.="machine_name"]/following-sibling::string[1])[1])' -`);
      if (model.code !== 0 || !model.stdout) throw new Error("Could not read the Mac hardware model.");
      if (!isMacBook(model.stdout)) {
        return { ok: false, applied: false, os: "other", hostname, message: "Device hardware model is outside the MacBook family." };
      }
      const imagePath = `${MAC_DIR}/${image.name}`;
      let published = await exec(client, publishProfileWallpaper(imagePath, imageHash), password + "\n");
      const needsUpload = published.code === 0 && published.stdout === "NEEDS_UPLOAD";
      if (needsUpload) {
        const prepared = await exec(client, `test ! -L ${MAC_DIR} && mkdir -p ${MAC_DIR} && chmod 755 ${MAC_DIR}`);
        if (prepared.code !== 0) throw new Error(prepared.stderr || "Could not prepare the Mac wallpaper upload.");
        try {
          await upload(client, imagePath, image.data);
          const readable = await exec(client, `chmod 644 ${imagePath}`);
          if (readable.code !== 0) throw new Error(readable.stderr || "Could not make the uploaded wallpaper readable.");
          published = await exec(client, publishProfileWallpaper(imagePath, imageHash, true), password + "\n");
        } finally {
          await exec(client, `rm -f ${imagePath}`).catch(() => {});
        }
      }
      if (published.code !== 0) {
        return { ok: false, applied: false, os, hostname, message: `Could not update ${MAC_PROFILE_WALLPAPER}: ${(published.stderr || `exit code ${published.code}`).slice(0, 200)}` };
      }
      if (published.stdout === "PENDING_LOGON") {
        return { ok: true, applied: false, os, hostname, message: "No one signed in; will retry next cycle." };
      }
      const desktopImagePath = published.stdout;
      if (!desktopImagePath.startsWith("/") || ![ `/.wallpaper/${image.name}`, MAC_PROFILE_WALLPAPER.slice(1) ].some(suffix => desktopImagePath.endsWith(suffix))) {
        throw new Error("The Mac did not report a valid desktop wallpaper path.");
      }
      const refreshed = await exec(client, refreshMacProfileWallpaper(desktopImagePath, imageHash), password + "\n");
      if (refreshed.code !== 0) throw new Error(refreshed.stderr || "Could not refresh the macOS wallpaper profile.");
      // Lock the wallpaper to ithelpdesk/root: unlock the store, apply, then re-lock it (immutable).
      await exec(client, unlockWallpaperStore(), password + "\n");
      let res;
      try {
        res = await exec(client, macApplyScript(desktopImagePath), password + "\n");
      } finally {
        await exec(client, lockWallpaperStore(), password + "\n"); // always leave it locked, even if the apply failed
      }
      if (res.stdout.includes("PENDING_LOGON")) {
        // shortcut: macOS has no logon hook without an agent/profile, so we retry each cycle until someone signs in
        return { ok: true, applied: false, os, hostname, message: "No one signed in; will retry next cycle." };
      }
      if (res.code !== 0 || !res.stdout.includes("APPLIED")) {
        return { ok: false, applied: false, os, hostname, message: (res.stderr || res.stdout || `exit code ${res.code}`).slice(0, 300) };
      }
      const action = needsUpload ? "Applied wallpaper" : "Reapplied cached wallpaper";
      return { ok: true, applied: true, os, hostname, message: `${action} for ${res.stdout.split("APPLIED:")[1]}` };
    }
  } finally {
    client.end();
  }
}

/** Runs `fn` over `items` with at most `limit` in flight. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}
