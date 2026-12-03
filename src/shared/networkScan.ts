import type { HostOsGuess, NetworkHost } from "../types";

/** Normalise a MAC to lowercase colon form with zero-padded octets: "A4-83-E7-1-2-3" -> "a4:83:e7:01:02:03". */
export function normalizeMac(mac: string): string {
  return mac.toLowerCase().replace(/-/g, ":").split(":").map(o => o.padStart(2, "0")).join(":");
}

/** Parse `arp -a` / `arp -an` output (macOS, Linux, Windows) into IP->MAC pairs, skipping incomplete entries. */
export function parseArpTable(output: string): Array<{ ip: string; mac: string }> {
  const out: Array<{ ip: string; mac: string }> = [];
  for (const line of output.split(/\r?\n/)) {
    const ip = line.match(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/)?.[1];
    const mac = line.match(/\b([0-9a-fA-F]{1,2}(?:[:-][0-9a-fA-F]{1,2}){5})\b/)?.[1];
    if (ip && mac) out.push({ ip, mac: normalizeMac(mac) });
  }
  return out;
}

/** Windows can exit successfully on an ICMP unreachable message. An echo reply includes a TTL. */
export function hasWindowsPingReply(stdout: string): boolean {
  return /\bTTL=\d+\b/i.test(stdout);
}

export function collectLanHosts(ips: string[], pinged: Set<string>, neighbors: ReturnType<typeof parseArpTable>) {
  const macByIp = new Map<string, string>();
  for (const { ip, mac } of neighbors) {
    const groupAddress = (parseInt(mac.slice(0, 2), 16) & 1) !== 0;
    if (!groupAddress && mac !== "00:00:00:00:00:00" && !macByIp.has(ip)) macByIp.set(ip, mac);
  }

  const hosts: Array<Pick<NetworkHost, "ip" | "mac" | "evidence">> = [];
  for (const ip of ips) {
    const mac = macByIp.get(ip) ?? null;
    const replied = pinged.has(ip);
    if (replied || mac) hosts.push({ ip, mac, evidence: replied ? "ping" : "arp" });
  }
  return hosts;
}

// shortcut: a partial list of Apple OUI prefixes — catches many Macs but not all; swap in the full IEEE OUI registry if coverage matters.
const APPLE_OUIS = new Set([
  "00:03:93", "00:0a:95", "00:0d:93", "00:16:cb", "00:17:f2", "00:1b:63", "00:1e:c2", "00:1f:f3",
  "00:21:e9", "00:23:df", "00:25:00", "00:26:bb", "00:3e:e1", "04:0c:ce", "04:1e:64", "04:f7:e4",
  "0c:3e:9f", "0c:74:c2", "10:40:f3", "10:9a:dd", "14:10:9f", "18:af:61", "1c:ab:a7", "20:c9:d0",
  "28:cf:e9", "28:e0:2c", "2c:b4:3a", "34:36:3b", "34:c0:59", "38:c9:86", "3c:07:54", "40:a6:d9",
  "40:d3:2d", "44:d8:84", "48:60:bc", "4c:57:ca", "4c:8d:79", "50:ea:d6", "54:72:4f", "58:55:ca",
  "5c:95:ae", "60:33:4b", "60:f4:45", "64:b9:e8", "68:96:7b", "6c:40:08", "70:cd:60", "70:de:e2",
  "78:4f:43", "78:ca:39", "7c:6d:62", "7c:d1:c3", "80:92:9f", "84:38:35", "88:63:df", "8c:85:90",
  "90:84:0d", "94:e9:6a", "98:01:a7", "98:b8:e3", "9c:04:eb", "9c:f3:87", "a4:83:e7", "a4:c3:61",
  "a8:66:7f", "a8:88:08", "ac:87:a3", "ac:bc:32", "b0:34:95", "b4:f0:ab", "b8:17:c2", "b8:e8:56",
  "bc:3b:af", "bc:92:6b", "c0:63:94", "c4:b3:01", "c8:1e:e7", "c8:69:cd", "cc:08:e0", "d0:81:7a",
  "d4:9a:20", "d8:1d:72", "dc:2b:2a", "dc:a9:04", "e0:ac:cb", "e4:c6:3d", "e8:80:2e", "ec:85:2f",
  "f0:18:98", "f0:db:f8", "f4:1b:a1", "f4:f1:5a", "f8:1e:df", "fc:fc:48"
]);

export function isAppleMac(mac: string): boolean {
  return APPLE_OUIS.has(normalizeMac(mac).slice(0, 8));
}

const WINDOWS_PORTS = new Set([445, 3389, 139]);

/** Best-effort OS guess for a host that is not reachable over SSH. Ports win over MAC vendor, which wins over the hostname. */
export function guessHostOs(signals: { mac: string | null; openPorts: number[]; hostname: string | null }): HostOsGuess {
  if (signals.openPorts.some(p => WINDOWS_PORTS.has(p))) return "windows";
  if (signals.mac && isAppleMac(signals.mac)) return "macos";
  const h = (signals.hostname || "").toLowerCase();
  if (/^desktop-|^win-|-pc$/.test(h)) return "windows";
  if (/macbook|imac|mac[- ]?(mini|pro|studio)/.test(h)) return "macos";
  return "unknown";
}
