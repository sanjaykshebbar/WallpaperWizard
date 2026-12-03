import { isValidAllowlistEntry } from "./ipMatch";

export function windowsSetupCommand(scriptUrl: string, serverHost: string): string {
  const command = `& ([scriptblock]::Create((irm '${scriptUrl.replaceAll("'", "''")}')))`;
  const firstOctet = Number(serverHost.split(".")[0]);
  const isServerIp = /^\d+(\.\d+){3}$/.test(serverHost) && isValidAllowlistEntry(serverHost) &&
    firstOctet > 0 && firstOctet !== 127 && firstOctet < 224;
  return isServerIp ? `${command} -ServerAddress '${serverHost}'` : command;
}
