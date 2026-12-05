import type { SetupDownloadUrls } from "../types";
import { ipMatchesEntry } from "./ipMatch";

export const setupPaths = {
  windows: "/setup/windows.ps1",
  windowsPolicy: "/setup/lock-wallpaper-windows.ps1",
  macos: "/setup/macos.sh",
  macosProfile: "/setup/macos-wallpaper-test.mobileconfig",
};

export const windowsOpenSshPath = "/setup/windows-openssh";

export function windowsOpenSshPackagePath(build: string, architecture: string): string | null {
  if (!/^\d{5,6}$/.test(build) || !["amd64", "arm64", "x86"].includes(architecture)) return null;
  return `${build}/${architecture}/OpenSSH-Server-Package~31bf3856ad364e35~${architecture}~~.cab`;
}

const scriptRevision = "7879d1489c4aecdbbbc8895fa2670ee2b2045cc1";
const githubSource = `https://raw.githubusercontent.com/sanjaykshebbar/WallpaperWizard/${scriptRevision}`;
const windowsSetupRevision = "436322d73d71e9b82f976f94a2ad9fe398d820bb";
const windowsPolicyRevision = "199278175ef7644109f218ecb26ebd2f57900da2";

export const setupSourceUrls: SetupDownloadUrls = {
  windows: `https://raw.githubusercontent.com/sanjaykshebbar/WallpaperWizard/${windowsSetupRevision}/public${setupPaths.windows}`,
  windowsPolicy: `https://raw.githubusercontent.com/sanjaykshebbar/WallpaperWizard/${windowsPolicyRevision}/public${setupPaths.windowsPolicy}`,
  macos: `${githubSource}/public${setupPaths.macos}`,
  macosProfile: `${githubSource}/payload/lock-wallpaper-macos-test.mobileconfig`,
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
    windowsPolicy: url.origin + setupPaths.windowsPolicy,
    macos: url.origin + setupPaths.macos,
    macosProfile: url.origin + setupPaths.macosProfile,
  };
}
