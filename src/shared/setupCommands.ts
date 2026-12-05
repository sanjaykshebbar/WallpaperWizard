import { isValidAllowlistEntry } from "./ipMatch";
import { setupPaths, windowsOpenSshPath } from "./setupScripts";

export function windowsSetupCommand(scriptUrl: string, serverHost: string): string {
  const packageUrl = new URL(windowsOpenSshPath, scriptUrl).href;
  const policyUrl = new URL(setupPaths.windowsPolicy, scriptUrl).href;
  const command = `& ([scriptblock]::Create((irm '${scriptUrl.replaceAll("'", "''")}'))) -OpenSshSource '${packageUrl}' -WallpaperPolicyUrl '${policyUrl}'`;
  const firstOctet = Number(serverHost.split(".")[0]);
  const isServerIp = /^\d+(\.\d+){3}$/.test(serverHost) && isValidAllowlistEntry(serverHost) &&
    firstOctet > 0 && firstOctet !== 127 && firstOctet < 224;
  return isServerIp ? `${command} -ServerAddress '${serverHost}'` : command;
}

export function macSetupCommand(scriptUrl: string, profileUrl: string, options: { token?: string; dryRun?: boolean } = {}): string {
  const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
  const setup = `curl -fsSL ${quote(scriptUrl)} | sudo bash -s -- --wallpaper-profile ${quote(profileUrl)}`;
  if (options.dryRun) return `(set -o pipefail; ${setup} --dry-run)`;
  const checkIn = options.token
    ? ` --check-in-url ${quote(new URL("macos-check-in", scriptUrl).href)} --check-in-token ${quote(options.token)}`
    : "";
  return `(set -o pipefail; ${setup}${checkIn} --close-terminal) && { if [ -t 1 ] && [ "\${TERM_PROGRAM:-}" = Apple_Terminal ]; then exit; fi; }`;
}
