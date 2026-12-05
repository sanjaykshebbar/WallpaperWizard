import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync } from "node:crypto";
import net from "net";
import fs from "node:fs";
import ssh2 from "ssh2";
import { resolveWallpaper } from "../src/shared/resolveWallpaper";
import { expandScanRange } from "../src/shared/ipMatch";
import { probeBanner, probeSshEndpoint, fetchHostFingerprint, pushWallpaper, unlockWallpaperStore, lockWallpaperStore, publishProfileWallpaper, MAC_PROFILE_WALLPAPER, windowsApplyScript, macApplyScript } from "../devicePush";
import { bannerOs, hasPinnedKey, isMacBook } from "../src/shared/deviceDiscovery";
import { setupDownloadUrls, setupSourceUrls, pickLanIp, windowsOpenSshPackagePath } from "../src/shared/setupScripts";
import { isDeviceAdminUsername } from "../src/shared/deviceAccount";
import { collectLanHosts, hasWindowsPingReply, parseArpTable, isAppleMac, guessHostOs } from "../src/shared/networkScan";
import { macSetupCommand, windowsSetupCommand } from "../src/shared/setupCommands";
import { version } from "../package.json";

const testHostKey = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey.export({ type: "sec1", format: "pem" });

test("saved device passwords remain valid for the plain and legacy local account names", () => {
  assert.equal(isDeviceAdminUsername("ithelpdesk"), true);
  assert.equal(isDeviceAdminUsername(".\\ITHELPDESK"), true);
  assert.equal(isDeviceAdminUsername("CONTOSO\\ithelpdesk"), false);
});

test("setup commands expose only WallpaperWizard routes", () => {
  assert.deepEqual(setupDownloadUrls(), {
    windows: "/setup/windows.ps1",
    windowsPolicy: "/setup/lock-wallpaper-windows.ps1",
    macos: "/setup/macos.sh",
    macosProfile: "/setup/macos-wallpaper-test.mobileconfig",
  });
  assert.match(setupSourceUrls.windows, /^https:\/\/raw\.githubusercontent\.com\/sanjaykshebbar\/WallpaperWizard\/[a-f0-9]{40}\/public\/setup\/windows\.ps1$/);
  assert.match(setupSourceUrls.windowsPolicy, /\/WallpaperWizard\/[a-f0-9]{40}\/public\/setup\/lock-wallpaper-windows\.ps1$/);
  assert.match(setupSourceUrls.macos, /^https:\/\/raw\.githubusercontent\.com\/sanjaykshebbar\/WallpaperWizard\/[a-f0-9]{40}\/public\/setup\/macos\.sh$/);
  assert.match(setupSourceUrls.macosProfile, /\/WallpaperWizard\/[a-f0-9]{40}\/payload\/lock-wallpaper-macos-test\.mobileconfig$/);
  assert.deepEqual(setupDownloadUrls("https://setup.example.test/"), {
    windows: "https://setup.example.test/setup/windows.ps1",
    windowsPolicy: "https://setup.example.test/setup/lock-wallpaper-windows.ps1",
    macos: "https://setup.example.test/setup/macos.sh",
    macosProfile: "https://setup.example.test/setup/macos-wallpaper-test.mobileconfig",
  });
  assert.equal(setupDownloadUrls("http://192.0.2.5:3000").macos, "http://192.0.2.5:3000/setup/macos.sh");
  assert.throws(() => setupDownloadUrls("ftp://setup.example.test"), /HTTP or HTTPS origin/);
  assert.throws(() => setupDownloadUrls("https://setup.example.test/path"), /HTTP or HTTPS origin/);
  assert.throws(() => setupDownloadUrls("https://user@setup.example.test"), /HTTP or HTTPS origin/);
});

test("MacBook setup command passes the test profile URL on the setup server", () => {
  const urls = setupDownloadUrls("https://setup.example.test");
  const command = macSetupCommand(urls.macos, urls.macosProfile, { token: "a".repeat(64) });
  assert.ok(command.includes("set -o pipefail"));
  assert.ok(command.includes("--wallpaper-profile 'https://setup.example.test/setup/macos-wallpaper-test.mobileconfig'"));
  assert.ok(command.includes("--check-in-url 'https://setup.example.test/setup/macos-check-in'"));
  assert.ok(command.includes("--close-terminal"));
  const preview = macSetupCommand(urls.macos, urls.macosProfile, { token: "a".repeat(64), dryRun: true });
  assert.ok(preview.endsWith("--dry-run)"));
  assert.ok(!preview.includes("--check-in-token") && !preview.includes("then exit"));
  const publicCommand = macSetupCommand(urls.macos, urls.macosProfile);
  assert.ok(publicCommand.includes("--wallpaper-profile 'https://setup.example.test/setup/macos-wallpaper-test.mobileconfig'"));
  assert.doesNotMatch(publicCommand, /--check-in-(url|token)/);
});

test("MacBook setup verifies the removable test profile before opening it", () => {
  const profile = fs.readFileSync(new URL("../payload/lock-wallpaper-macos-test.mobileconfig", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const setup = fs.readFileSync(new URL("../public/setup/macos.sh", import.meta.url), "utf8");
  const hash = createHash("sha256").update(profile).digest("hex");
  assert.ok(profile.includes("<key>PayloadRemovalDisallowed</key>\n  <false/>"));
  assert.ok(setup.includes(`profile_sha256='${hash}'`));
  const verify = setup.indexOf('"$downloaded_sha256" = "$profile_sha256"');
  assert.ok(verify >= 0 && verify < setup.indexOf('open_wallpaper_profile "$profile_file"'));
});

test("setup scripts report the app release version", () => {
  const windows = fs.readFileSync(new URL("../public/setup/windows.ps1", import.meta.url), "utf8");
  const macos = fs.readFileSync(new URL("../public/setup/macos.sh", import.meta.url), "utf8");
  assert.ok(windows.includes(`WallpaperWizard Windows setup v${version}`));
  assert.ok(macos.includes(`readonly version=${version}\n`));
});

test("Windows setup verifies the downloaded wallpaper policy before queuing it", () => {
  const policy = fs.readFileSync(new URL("../public/setup/lock-wallpaper-windows.ps1", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const setup = fs.readFileSync(new URL("../public/setup/windows.ps1", import.meta.url), "utf8");
  const expected = createHash("sha256").update(policy).digest("hex");
  assert.ok(setup.includes(`$wallpaperPolicyHash = '${expected}'`));
  const verify = setup.indexOf("(Get-FileHash -LiteralPath $download -Algorithm SHA256).Hash -ne $wallpaperPolicyHash");
  assert.ok(verify >= 0 && verify < setup.indexOf("[IO.File]::Move($download, $pendingPolicy)"));
});

test("pickLanIp returns the first non-internal IPv4, skipping loopback and IPv6", () => {
  assert.equal(pickLanIp({
    lo0: [{ family: "IPv4", internal: true, address: "127.0.0.1" }],
    en0: [{ family: "IPv6", internal: false, address: "fe80::1" }, { family: "IPv4", internal: false, address: "192.168.1.42" }]
  }), "192.168.1.42");
  assert.equal(pickLanIp({ en0: [{ family: 4, internal: false, address: "10.0.0.5" }] }), "10.0.0.5"); // numeric family (older Node)
  assert.equal(pickLanIp({ lo0: [{ family: "IPv4", internal: true, address: "127.0.0.1" }] }), null);
  assert.equal(pickLanIp({}), null);
});

test("setup prefers the server interface on the configured client subnet", () => {
  const interfaces = {
    tailscale: [{ family: "IPv4", internal: false, address: "100.97.198.68", cidr: "100.97.198.68/32" }],
    ethernet: [{ family: "IPv4", internal: false, address: "10.0.0.8", cidr: "10.0.0.8/24" }],
    wifi: [{ family: "IPv4", internal: false, address: "10.0.0.9", cidr: "10.0.0.9/24" }]
  };
  assert.equal(pickLanIp(interfaces, ["10.0.0.0/24"]), "10.0.0.8");
  assert.equal(pickLanIp(interfaces, ["10.0.0.6"]), "10.0.0.8");
});

test("Windows setup passes the LAN server address and prompts when the host is ambiguous", () => {
  const url = "https://setup.example.test/setup/windows.ps1";
  const command = "& ([scriptblock]::Create((irm 'https://setup.example.test/setup/windows.ps1'))) -OpenSshSource 'https://setup.example.test/setup/windows-openssh' -WallpaperPolicyUrl 'https://setup.example.test/setup/lock-wallpaper-windows.ps1'";
  assert.equal(windowsSetupCommand(url, "10.0.0.7"), `${command} -ServerAddress '10.0.0.7'`);
  assert.equal(windowsSetupCommand(url, "localhost"), command);
  assert.equal(windowsSetupCommand(url, "127.0.0.1"), command);
  assert.equal(windowsSetupCommand(url, "wizard.example.test"), command);
});

test("the OpenSSH package route selects only known architecture CAB files for valid build numbers", () => {
  assert.equal(windowsOpenSshPackagePath("26100", "amd64"), "26100/amd64/OpenSSH-Server-Package~31bf3856ad364e35~amd64~~.cab");
  assert.equal(windowsOpenSshPackagePath("26100", "arm64"), "26100/arm64/OpenSSH-Server-Package~31bf3856ad364e35~arm64~~.cab");
  assert.equal(windowsOpenSshPackagePath("26100.1", "amd64"), null);
  assert.equal(windowsOpenSshPackagePath("26100", "../db.json"), null);
});

const wp = (id: string, scope: "org" | "group" | "device", target: string | null, extra: object = {}) => ({
  id, scope, target, isActive: true, scheduledStart: null, scheduledEnd: null, updatedAt: "2026-01-01T00:00:00.000Z", ...extra
});

test("device beats group beats org; inactive and out-of-window never win", () => {
  const now = new Date("2026-06-01T12:00:00Z");
  const all = [
    wp("org", "org", null),
    wp("sales", "group", "Sales"),
    wp("mine", "device", "dev1"),
    wp("off", "device", "dev2", { isActive: false }),
    wp("future", "group", "Lobby", { scheduledStart: "2027-01-01T00:00:00Z" })
  ];
  assert.equal(resolveWallpaper(all, { id: "dev1", group: "Sales" }, now)?.id, "mine");
  assert.equal(resolveWallpaper(all, { id: "dev9", group: "Sales" }, now)?.id, "sales");
  assert.equal(resolveWallpaper(all, { id: "dev2", group: null }, now)?.id, "org");
  assert.equal(resolveWallpaper(all, { id: "dev3", group: "Lobby" }, now)?.id, "org");
  assert.equal(resolveWallpaper([], { id: "dev1", group: null }, now), null);
});

test("newest wallpaper wins among the same scope", () => {
  const all = [wp("old", "org", null), wp("new", "org", null, { updatedAt: "2026-02-01T00:00:00.000Z" })];
  assert.equal(resolveWallpaper(all, { id: "x", group: null })?.id, "new");
});

test("scan ranges expand to hosts and reject oversized/invalid input", () => {
  assert.deepEqual(expandScanRange("10.0.0.5"), ["10.0.0.5"]);
  assert.deepEqual(expandScanRange("192.168.1.0/30"), ["192.168.1.1", "192.168.1.2"]);
  assert.equal(expandScanRange("192.168.1.77/24")?.length, 254);
  assert.equal(expandScanRange("10.0.0.0/20")?.length, 4094);
  assert.equal(expandScanRange("10.0.0.0/19"), null);
  assert.equal(expandScanRange("not-an-ip"), null);
});

test("OS from the SSH banner ident: Windows is reliable, everything else is 'other' until a push confirms it", () => {
  assert.equal(bannerOs("SSH-2.0-OpenSSH_for_Windows_9.5"), "windows");
  assert.equal(bannerOs("SSH-2.0-OpenSSH_10.3"), "other"); // macOS and Linux look the same here
  assert.equal(bannerOs("SSH-2.0-OpenSSH_10.5"), "other");
  assert.equal(bannerOs("SSH-2.0-Go"), "other");
});

test("the device list and push targets require a pinned host key, nothing more", () => {
  const sshFingerprint = "SHA256:" + "A".repeat(43);
  assert.equal(hasPinnedKey({ sshFingerprint }), true);
  assert.equal(hasPinnedKey({ sshFingerprint: "" }), false);
  assert.equal(hasPinnedKey({}), false);
});

test("network inventory: ARP parses across OSes, and the OS guess ranks ports > MAC vendor > hostname", () => {
  const macArp = "? (172.25.148.45) at a4:83:e7:11:22:33 on en0 ifscope [ethernet]\n" +
    "? (172.25.148.1) at 0:11:22:aa:bb:cc on en0 ifscope [ethernet]\n" +
    "? (172.25.148.9) at (incomplete) on en0";
  const winArp = "Interface: 172.25.148.137 --- 0xb\r\n  172.25.148.45        a4-83-e7-11-22-33     dynamic\r\n";
  assert.deepEqual(parseArpTable(macArp), [
    { ip: "172.25.148.45", mac: "a4:83:e7:11:22:33" },
    { ip: "172.25.148.1", mac: "00:11:22:aa:bb:cc" } // short octet gets zero-padded; incomplete entry dropped
  ]);
  assert.deepEqual(parseArpTable(winArp), [{ ip: "172.25.148.45", mac: "a4:83:e7:11:22:33" }]);

  assert.equal(isAppleMac("A4-83-E7-11-22-33"), true);
  assert.equal(isAppleMac("00:11:22:aa:bb:cc"), false);

  assert.equal(guessHostOs({ mac: "a4:83:e7:11:22:33", openPorts: [445], hostname: "johns-macbook.local" }), "windows"); // a Windows port wins over everything
  assert.equal(guessHostOs({ mac: "a4:83:e7:11:22:33", openPorts: [], hostname: null }), "macos");
  assert.equal(guessHostOs({ mac: "00:11:22:aa:bb:cc", openPorts: [3389], hostname: null }), "windows");
  assert.equal(guessHostOs({ mac: "00:11:22:aa:bb:cc", openPorts: [], hostname: "DESKTOP-AB12" }), "windows");
  assert.equal(guessHostOs({ mac: "00:11:22:aa:bb:cc", openPorts: [], hostname: "mac-studio.local" }), "macos");
  assert.equal(guessHostOs({ mac: "00:11:22:aa:bb:cc", openPorts: [], hostname: "printer.local" }), "unknown");
  assert.equal(guessHostOs({ mac: null, openPorts: [], hostname: null }), "unknown");
});

test("LAN inventory accepts echo replies and usable in-range neighbors without SSH", () => {
  const ips = ["10.0.0.8", "10.0.0.9", "10.0.0.10", "10.0.0.11", "10.0.0.12"];
  const pinged = new Set(["10.0.0.8", "10.0.0.9", "10.0.1.8"]);
  const neighbors = [
    { ip: "10.0.0.9", mac: "00:11:22:33:44:55" },
    { ip: "10.0.0.9", mac: "00:11:22:33:44:66" },
    { ip: "10.0.0.10", mac: "a4:83:e7:11:22:33" },
    { ip: "10.0.0.11", mac: "ff:ff:ff:ff:ff:ff" },
    { ip: "10.0.0.12", mac: "00:00:00:00:00:00" },
    { ip: "10.0.1.11", mac: "00:11:22:33:44:77" }
  ];
  assert.deepEqual(collectLanHosts(ips, pinged, neighbors), [
    { ip: "10.0.0.8", mac: null, evidence: "ping" },
    { ip: "10.0.0.9", mac: "00:11:22:33:44:55", evidence: "ping" },
    { ip: "10.0.0.10", mac: "a4:83:e7:11:22:33", evidence: "arp" }
  ]);
  assert.equal(hasWindowsPingReply("Reply from 10.0.0.9: bytes=32 time<1ms TTL=128"), true);
  assert.equal(hasWindowsPingReply("Reply from 10.0.0.7: Destination host unreachable."), false);
});

test("macOS push unlocks the wallpaper store, then re-locks it root-owned + immutable", () => {
  const unlock = unlockWallpaperStore();
  const lock = lockWallpaperStore();
  assert.match(unlock, /chflags noschg/);      // hand the store back so WindowServer can write it
  assert.match(unlock, /chown "\$2":staff/);
  assert.match(lock, /chown root:wheel/);       // then only root/ithelpdesk can change it
  assert.match(lock, /chmod 444/);
  assert.match(lock, /chflags schg/);
  for (const s of [unlock, lock]) {
    assert.match(s, /stat -f %Su \/dev\/console/);                     // acts on the console user
    assert.match(s, /com\.apple\.wallpaper\/Store\/Index\.plist/);     // modern store
    assert.match(s, /Dock\/desktoppicture\.db/);                       // legacy store
  }
});

test("only MacBook hardware models qualify for macOS wallpaper pushes", () => {
  for (const model of ["MacBook", "MacBook Air", "MacBook Pro", "MacBook Neo"]) {
    assert.equal(isMacBook(model), true);
  }
  for (const model of ["Mac mini", "Mac Studio", "iMac", "Mac Pro", "MacBookish"]) {
    assert.equal(isMacBook(model), false);
  }
});

test("probeBanner reads the full SSH ident line and returns null for closed ports", async () => {
  const server = net.createServer(s => {
    s.write("SSH-2.0-OpenSSH_");
    setTimeout(() => s.end("for_Windows_9.5\r\n"), 25);
  });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as net.AddressInfo).port;
  assert.equal(await probeBanner("127.0.0.1", 1000, port), "SSH-2.0-OpenSSH_for_Windows_9.5");
  server.close();
  assert.equal(await probeBanner("127.0.0.1", 300, port), null);
});

test("SSH probes select the interface that receives a banner", async () => {
  const banner = "SSH-2.0-OpenSSH_for_Windows_9.5";
  const server = net.createServer(socket => {
    if (socket.remoteAddress === "127.0.0.2") socket.write(`${banner}\r\n`);
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const { port } = server.address() as net.AddressInfo;
    assert.deepEqual(await probeSshEndpoint("127.0.0.1", 1000, port, ["127.0.0.1", "127.0.0.2"]), {
      localAddress: "127.0.0.2",
      banner,
    });
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

test("host-key pinning: fingerprint is learned without auth, and a mismatched host never receives the password", async () => {
  const passwordsSeen: Array<{ username: string; password: string }> = [];
  const server = new ssh2.Server({ hostKeys: [testHostKey] }, client => {
    client.on("authentication", ctx => {
      if (ctx.method === "password") passwordsSeen.push({ username: ctx.username, password: ctx.password });
      ctx.reject();
    });
    client.on("error", () => {});
  });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as net.AddressInfo).port;

  const parsed = ssh2.utils.parseKey(testHostKey);
  const digest = createHash("sha256").update((Array.isArray(parsed) ? parsed[0] : parsed as any).getPublicSSH()).digest();
  const expected = { id: digest.toString("hex").slice(0, 32), sha256: `SHA256:${digest.toString("base64").replace(/=+$/, "")}` };

  // Both helpers use port 22; route them to our test server
  const realConnect = (ssh2.Client.prototype as any).connect;
  (ssh2.Client.prototype as any).connect = function (cfg: any) {
    return realConnect.call(this, { ...cfg, port });
  };
  try {
    assert.deepEqual(await fetchHostFingerprint("127.0.0.1"), expected);
    assert.equal(passwordsSeen.length, 0);

    await assert.rejects(
      pushWallpaper("127.0.0.1", "SHA256:" + "A".repeat(43), "secret", { name: "wallpaper-a.jpg", data: Buffer.from("x") }, "windows"),
      /Host key changed/
    );
    assert.equal(passwordsSeen.length, 0, "password must not be sent to an unpinned host");

    await assert.rejects(
      pushWallpaper("127.0.0.1", expected.sha256, "secret", { name: "wallpaper-a.jpg", data: Buffer.from("x") }, "windows"),
      /authentication/i
    );
    await assert.rejects(
      pushWallpaper("127.0.0.1", expected.sha256, "secret", { name: "wallpaper-a.jpg", data: Buffer.from("x") }, "macos"),
      /authentication/i
    );
    assert.deepEqual(passwordsSeen, [
      { username: "ithelpdesk", password: "secret" },
      { username: "ithelpdesk", password: "secret" }
    ], "pinned hosts only receive credentials for the configured local administrator");
  } finally {
    (ssh2.Client.prototype as any).connect = realConnect;
    server.close();
  }
});

test("unsafe wallpaper file names are refused before connecting", async () => {
  await assert.rejects(
    pushWallpaper("127.0.0.1", "x", "p", { name: "a'; rm -rf /", data: Buffer.from("") }, "windows"),
    /Unsafe/
  );
});

test("wallpaper files are untouched when the authenticated session fails the local admin check", async () => {
  let fileSessions = 0;
  let platform: "windows" | "macos" = "windows";
  const server = new ssh2.Server({ hostKeys: [testHostKey] }, client => {
    client.on("authentication", ctx => ctx.method === "password" ? ctx.accept() : ctx.reject());
    client.on("error", () => {});
    client.on("ready", () => client.on("session", accept => {
      const session = accept();
      session.on("sftp", (_accept, reject) => { fileSessions++; reject(); });
      session.on("exec", (accept, _reject, info) => {
        const stream = accept();
        const encoded = info.command.split("-EncodedCommand ")[1];
        const command = encoded ? Buffer.from(encoded, "base64").toString("utf16le") : info.command;
        const output = command === "hostname" ? "test-device"
          : command === "uname -s" && platform === "macos" ? "Darwin"
          : command === "$env:OS" && platform === "windows" ? "Windows_NT" : "";
        if (/New-Item|mkdir|Remove-Item/.test(command)) fileSessions++;
        stream.exit(output ? 0 : 1);
        stream.end(output);
      });
    }));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as net.AddressInfo).port;
  const realConnect = ssh2.Client.prototype.connect;
  ssh2.Client.prototype.connect = function (config) { return realConnect.call(this, { ...config, port }); };
  try {
    const key = await fetchHostFingerprint("127.0.0.1");
    assert.ok(key);
    for (const os of ["windows", "macos"] as const) {
      platform = os;
      const result = await pushWallpaper("127.0.0.1", key.sha256, "secret", { name: "wallpaper-test.jpg", data: Buffer.from("x") }, os);
      assert.equal(result.ok, false);
      assert.match(result.message, /local .*ithelpdesk administrator account/);
    }
    assert.equal(fileSessions, 0);
  } finally {
    ssh2.Client.prototype.connect = realConnect;
    server.close();
  }
});

test("macOS push publishes into the desktop user's hidden folder and profiles use that path", () => {
  assert.equal(MAC_PROFILE_WALLPAPER, "~/.wallpaper/WallpaperWizard.jpg");
  for (const file of ["../public/setup/lock-wallpaper-macos.mobileconfig", "../payload/lock-wallpaper-macos-test.mobileconfig"]) {
    const profile = fs.readFileSync(new URL(file, import.meta.url), "utf8");
    assert.ok(profile.includes(`<string>${MAC_PROFILE_WALLPAPER}</string>`));
  }
  const s = publishProfileWallpaper("/Users/Shared/WallpaperWizard/wallpaper-abc.png", "a".repeat(64));
  assert.ok(s.includes('dir="$1/.wallpaper"'));
  assert.ok(s.includes('-u "$U" /bin/sh'));
  assert.ok(s.includes('printf "%s\\n" "$dir/$3"'));
  assert.ok(macApplyScript("/Users/Local User/.wallpaper/wallpaper-abc.png").includes("item 1 of argv"));
});

test("the Windows logon task copies the wallpaper into a hidden folder in the running user's profile", () => {
  const script = windowsApplyScript("C:\\ProgramData\\WallpaperWizard\\wallpaper-abc.png", "a".repeat(64));
  assert.ok(script.includes("Join-Path $env:USERPROFILE '.wallpaper'"));
  assert.ok(script.includes("[IO.FileAttributes]::Hidden"));
  assert.ok(script.includes("Copy-Item -LiteralPath"));
  assert.ok(script.includes("Get-FileHash -LiteralPath $image"));
  assert.ok(script.includes("SystemParametersInfo(20, 0, $image, 3)"));
});

test("Windows pushes publish the protected JPEG used by the optional desktop wallpaper policy", () => {
  const hash = "a".repeat(64);
  const script = windowsApplyScript("C:\\ProgramData\\WallpaperWizard\\wallpaper-abc.png", hash);
  const policy = fs.readFileSync(new URL("../public/setup/lock-wallpaper-windows.ps1", import.meta.url), "utf8");
  const protectedPath = "Join-Path $env:ProgramFiles 'WallpaperWizard\\WallpaperWizard.jpg'";
  assert.ok(policy.includes(protectedPath));
  assert.ok(script.includes(protectedPath));
  assert.match(script, /\[Drawing\.Imaging\.ImageFormat\]::Jpeg/);
  assert.ok(script.includes("Get-Content -LiteralPath $sourceHash"));
  assert.ok(script.includes(hash.toUpperCase()));
  assert.ok(script.includes("pending-wallpaper-lock.ps1"));
  const publish = script.indexOf("[IO.File]::Move($staged, $managedImage)");
  const applyPolicy = script.indexOf("ReadAllText($pendingPolicy)");
  assert.ok(publish >= 0 && applyPolicy > publish, "publish the managed image before running the queued policy");
  assert.ok(policy.includes("Name 'NoChangingWallPaper' -PropertyType DWord -Value 1"));
  assert.ok(policy.includes("Name 'Wallpaper' -PropertyType String -Value $managedImage"));
  assert.ok(policy.includes("Name 'WallpaperStyle' -PropertyType String -Value '4'"));
  assert.ok(policy.includes("$_.SID -ne $exemptSid"));
});

test("Windows and macOS reapply matching images and transfer changed images", async () => {
  const cachedImage = Buffer.from("cached image");
  const newImage = Buffer.from("new image");
  const cachedHash = createHash("sha256").update(cachedImage).digest("hex");
  const ok = ssh2.utils.sftp.STATUS_CODE.OK;
  let platform: "windows" | "macos" = "windows";
  const transfers: Buffer[] = [];
  const windowsScripts: string[] = [];
  let applied = 0;
  const server = new ssh2.Server({ hostKeys: [testHostKey] }, client => {
    client.on("authentication", ctx => ctx.method === "password" ? ctx.accept() : ctx.reject());
    client.on("error", () => {});
    client.on("ready", () => client.on("session", accept => {
      const session = accept();
      session.on("sftp", acceptSftp => {
        const sftp = acceptSftp();
        sftp.on("OPEN", id => sftp.handle(id, Buffer.from("image")));
        sftp.on("WRITE", (id, _handle, _offset, bytes) => {
          transfers.push(Buffer.from(bytes));
          sftp.status(id, ok);
        });
        sftp.on("CLOSE", id => sftp.status(id, ok));
      });
      session.on("exec", (accept, _reject, { command }) => {
        const stream = accept();
        if (platform === "windows" && command.length > 8191) {
          stream.stderr.write("The command line is too long.");
          stream.exit(1);
          stream.end();
          return;
        }
        const encoded = command.split("-EncodedCommand ")[1];
        const script = encoded ? Buffer.from(encoded, "base64").toString("utf16le") : command;
        if (script.includes("[Console]::OpenStandardInput()")) {
          const chunks: Buffer[] = [];
          stream.on("data", (chunk: Buffer) => chunks.push(chunk));
          stream.on("end", () => {
            windowsScripts.push(Buffer.concat(chunks).toString("utf8"));
            applied++;
            stream.exit(0);
            stream.end("APPLIED:desktop-user");
          });
          return;
        }
        stream.on("data", () => {});
        let stdout = "";
        if (script === "hostname") stdout = "test-device";
        if (script === "uname -s" && platform === "macos") stdout = "Darwin";
        if (script === "$env:OS" && platform === "windows") stdout = "Windows_NT";
        if (script.includes("WW_LOCAL_ADMIN")) stdout = "WW_LOCAL_ADMIN";
        if (script.includes("SPHardwareDataType")) stdout = "MacBook Pro";
        if (script.includes('tell application "System Events"')) {
          applied++;
          stdout = "APPLIED:desktop-user";
        } else if (script.includes("Get-FileHash")) {
          if (script.includes(cachedHash)) stdout = "wallpaper-cached.jpg";
        } else if (script.includes("NEEDS_UPLOAD")) {
          stdout = script.includes(cachedHash) || script.endsWith(" 1")
            ? "/Users/desktop-user/.wallpaper/WallpaperWizard.jpg"
            : "NEEDS_UPLOAD";
        }
        stream.exit(0);
        stream.end(stdout);
      });
    }));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as net.AddressInfo).port;
  const realConnect = ssh2.Client.prototype.connect;
  ssh2.Client.prototype.connect = function (config) { return realConnect.call(this, { ...config, port }); };
  try {
    const key = await fetchHostFingerprint("127.0.0.1");
    assert.ok(key);
    for (const os of ["windows", "macos"] as const) {
      platform = os;
      const result = await pushWallpaper("127.0.0.1", key.sha256, "secret", { name: "wallpaper-test.jpg", data: cachedImage }, os);
      assert.equal(result.ok, true, result.message);
      assert.match(result.message, /reapplied/i);
    }
    assert.deepEqual(transfers, []);
    assert.equal(applied, 2);
    for (const os of ["windows", "macos"] as const) {
      platform = os;
      const result = await pushWallpaper("127.0.0.1", key.sha256, "secret", { name: "wallpaper-next.jpg", data: newImage }, os);
      assert.equal(result.ok, true, result.message);
      assert.match(result.message, /^Applied wallpaper/);
    }
    assert.deepEqual(transfers, [newImage, newImage]);
    assert.deepEqual(windowsScripts, [
      windowsApplyScript("C:\\ProgramData\\WallpaperWizard\\wallpaper-cached.jpg", cachedHash),
      windowsApplyScript("C:\\ProgramData\\WallpaperWizard\\wallpaper-next.jpg", createHash("sha256").update(newImage).digest("hex")),
    ]);
    assert.equal(applied, 4);
  } finally {
    ssh2.Client.prototype.connect = realConnect;
    server.close();
  }
});
