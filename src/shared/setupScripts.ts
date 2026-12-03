import type { SetupDownloadUrls } from "../types";
import { ipMatchesEntry } from "./ipMatch";

export const setupPaths = {
  windows: "/setup/windows.ps1",
  macos: "/setup/macos.sh",
};

const scriptRevision = "515588700061047afa5365ae39bf06f81e6253f6";
const githubSource = `https://raw.githubusercontent.com/sanjaykshebbar/WallpaperWizard/${scriptRevision}/public`;

export const setupSourceUrls: SetupDownloadUrls = {
  windows: githubSource + setupPaths.windows,
  macos: githubSource + setupPaths.macos,
};

/** Prefer the interface on a configured client network when selecting a setup address. */
export function pickLanIp(
  interfaces: Record<string, Array<{ family: string | number; internal: boolean; address: string; cidr?: string | null }> | undefined>,
  scanRanges: string[] = []
): string | null {
  const addresses = Object.values(interfaces).flatMap(iface => iface ?? [])
    .filter(info => !info.internal && (info.family === "IPv4" || info.family === 4));
  const lan = addresses.find(({ address, cidr }) => scanRanges.some(range =>
    ipMatchesEntry(address, range) || (cidr && ipMatchesEntry(range.split("/")[0], cidr))
  ));
  return lan?.address ?? addresses[0]?.address ?? null;
}

export function setupDownloadUrls(baseUrl?: string): SetupDownloadUrls {
  if (!baseUrl?.trim()) return setupPaths;

  const invalid = "WW_SETUP_BASE_URL must be an HTTP or HTTPS origin, such as https://setup.example.com.";
  let url: URL;
  try {
    url = new URL(baseUrl.trim());
  } catch {
    throw new Error(invalid);
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.href !== `${url.origin}/`) {
    throw new Error(invalid);
  }

  return {
    windows: url.origin + setupPaths.windows,
    macos: url.origin + setupPaths.macos,
  };
}
