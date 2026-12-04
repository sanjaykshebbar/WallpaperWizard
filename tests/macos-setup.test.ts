import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const bash = process.platform === "win32"
  ? "C:/Program Files/Git/bin/bash.exe"
  : "/bin/bash";
const bashUnavailable = !fs.existsSync(bash);

const shim = `#!/bin/bash
set -euo pipefail
trace="$WW_TEST_ROOT/trace"
case "$(basename "$0")" in
  uname) echo Darwin ;;
  sw_vers) echo 15.6.1 ;;
  id)
    case "$*" in
      -u) echo 0 ;;
      '-u fixture') echo 501 ;;
      '-u ithelpdesk') echo 502 ;;
      '-Gn ithelpdesk') echo 'staff admin' ;;
      *) exit 1 ;;
    esac ;;
  stat) echo '0:755' ;;
  system_profiler) echo '<plist />' ;;
  xmllint) echo 'MacBook Pro' ;;
  dscl) echo 'UniqueID: 502' ;;
  systemsetup)
    case "$1" in
      -getremotelogin)
        if [[ -f "$WW_TEST_ROOT/remote" ]]; then echo 'Remote Login: On'; else echo 'Remote Login: Off'; fi ;;
      -setremotelogin)
        printf 'enable\n' >> "$trace"
        : > "$WW_TEST_ROOT/remote" ;;
      *) exit 1 ;;
    esac ;;
  sshd)
    if [[ "$1" == -t ]]; then
      [[ ! -f "$WW_TEST_ROOT/reject-ssh" ]]
    elif grep -q '^VersionAddendum ' "$3"; then
      sed -n 's/^VersionAddendum /versionaddendum /p' "$3"
    else
      echo 'versionaddendum none'
    fi ;;
  ssh-keygen) printf 'keygen\n' >> "$trace" ;;
  profiles)
    if [[ -f "$WW_TEST_ROOT/installed" ]] || { [[ -f "$WW_TEST_ROOT/approve" ]] && (( $(grep -cx open "$trace" || true) >= $(cat "$WW_TEST_ROOT/approve") )); }; then
      echo '_computerlevel[1] attribute: profileIdentifier: com.wallpaperwizard.test.wallpaper-lock'
    else
      echo 'There are no configuration profiles installed in the system domain'
    fi ;;
  sudo)
    while [[ "$1" != -- ]]; do shift; done
    shift
    "$@" ;;
  curl)
    if [[ " $* " == *' --request POST '* ]]; then
      IFS= read -r header
      [[ "$header" =~ ^header.*Bearer[[:space:]][a-f0-9]{64} ]] || exit 1
      printf 'check-in\n' >> "$trace"
      printf '200'
      exit 0
    fi
    printf 'download\n' >> "$trace"
    if [[ -f "$WW_TEST_ROOT/transient" ]]; then
      rm "$WW_TEST_ROOT/transient"
      echo 'external diagnostic: secret-token' >&2
      printf '000'
      exit 28
    fi
    while [[ "$1" != --output ]]; do shift; done
    cp "$WW_TEST_ROOT/payload" "$2"
    printf '200' ;;
  shasum) shasum_value=$(cmp -s "$3" "$WW_TEST_ROOT/expected" && cat "$WW_TEST_ROOT/hash" || echo invalid); printf '%s\n' "$shasum_value" ;;
  sleep) printf 'wait\n' >> "$trace" ;;
  launchctl)
    for last; do :; done
    case "$last" in
      x-apple.*) printf 'settings\n' >> "$trace" ;;
      *) printf 'open\n' >> "$trace" ;;
    esac ;;
  open) exit 0 ;;
  mv) shift; /bin/mv -f "$@" ;;
  *) exit 99 ;;
esac
`;

function bashPath(file: string): string {
  return file.replaceAll("\\", "/").replace(/^([A-Za-z]):/, (_, drive: string) => "/" + drive.toLowerCase());
}

function useFixture(run: (fixture: {
  write: (name: string, contents?: string) => void;
  mkdir: (name: string) => void;
  read: (name: string) => string;
  exists: (name: string) => boolean;
  setup: (...args: string[]) => ReturnType<typeof spawnSync>;
  cacheContents: () => string[];
  logs: () => string[];
}) => void): void {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ww-setup-test-"));
  try {
    const program = fs.readFileSync(new URL("../public/setup/macos.sh", import.meta.url), "utf8").replace(/\r\n/g, "\n");
    const pin = program.match(/^readonly profile_sha256='([0-9a-f]{64})'$/m)?.[1];
    assert.ok(pin);
    const bin = path.join(root, "bin");
    fs.mkdirSync(bin);
    const absoluteTools = [
      "/usr/bin/uname", "/usr/bin/sw_vers", "/usr/bin/id", "/usr/bin/stat", "/usr/sbin/system_profiler", "/usr/bin/xmllint",
      "/usr/bin/dscl", "/usr/sbin/systemsetup", "/usr/sbin/sshd", "/usr/bin/ssh-keygen", "/usr/bin/profiles",
      "/usr/bin/sudo", "/usr/bin/curl", "/usr/bin/shasum", "/bin/sleep", "/bin/launchctl", "/usr/bin/open", "/bin/mv"
    ];
    let instrumented = program;
    for (const absolute of absoluteTools) {
      const name = path.posix.basename(absolute);
      fs.writeFileSync(path.join(bin, name), shim, { mode: 0o700 });
      instrumented = instrumented.replaceAll(absolute, '"' + bashPath(path.join(bin, name)) + '"');
    }
    const write = (name: string, contents = "") => fs.writeFileSync(path.join(root, name), contents);
    const read = (name: string) => fs.readFileSync(path.join(root, name), "utf8");
    const exists = (name: string) => fs.existsSync(path.join(root, name));
    write("trace");
    write("sshd_config", "# test config\n");
    write("payload", "verified test fixture");
    write("expected", "verified test fixture");
    write("hash", pin);
    write("setup.sh", instrumented);
    const target = (name: string) => bashPath(path.join(root, name));
    const setup = (...args: string[]) => spawnSync(bash, [
      target("setup.sh"), "--ssh-config", target("sshd_config"), "--lock-dir", target("lock"),
      "--wallpaper-profile", "https://setup.example.test/profile", "--profile-dir", target("cache"),
      "--attempts", "3", ...args
    ], { env: { ...process.env, SUDO_USER: "fixture", SUDO_UID: "501", WW_TEST_ROOT: bashPath(root) },
      encoding: "utf8", timeout: 6000, windowsHide: true });
    run({ write, mkdir: name => fs.mkdirSync(path.join(root, name)), read, exists, setup,
      cacheContents: () => fs.readdirSync(path.join(root, "cache")),
      logs: () => fs.readdirSync(root).filter(name => name.startsWith("wallpaperwizard-macos-setup.log.")).map(read) });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test("MacBook dry-run previews every operation without writing or locking", { skip: bashUnavailable }, () => {
  useFixture(({ setup, read, exists }) => {
    const result = setup("--dry-run", "--stage-only");
    assert.equal(result.status, 0, String(result.stderr));
    assert.match(String(result.stderr), /summary runtime_seconds=\d+ processed=0 skipped=0 planned=3 errors=0 exit_code=0/);
    assert.equal(read("trace"), "");
    assert.equal(read("sshd_config"), "# test config\n");
    assert.ok(!exists("cache") && !exists("lock") && !exists("remote"));
  });
});

test("MacBook setup retries a transient download and skips completed operations on rerun", { skip: bashUnavailable }, () => {
  useFixture(({ setup, read, write, exists, cacheContents }) => {
    write("transient");
    const first = setup("--stage-only", "--verbose");
    assert.equal(first.status, 0, String(first.stderr));
    assert.match(String(first.stderr), /Retrying in 1\.\d{3}s/);
    assert.doesNotMatch(String(first.stderr), /secret-token/);
    assert.match(String(first.stderr), /processed=3 skipped=0 planned=0 errors=0 exit_code=0/);
    assert.equal(read("trace"), "enable\ndownload\nwait\ndownload\nopen\nsettings\n");
    assert.match(read("sshd_config"), /^# WallpaperWizard discovery\nVersionAddendum WW_MACOS/);
    assert.deepEqual(cacheContents(), ["WallpaperWizard-Test.mobileconfig"]);
    assert.ok(!exists("lock"));

    const second = setup("--stage-only", "--verbose");
    assert.equal(second.status, 0, String(second.stderr));
    assert.match(String(second.stderr), /processed=0 skipped=3 planned=0 errors=0 exit_code=0/);
    assert.equal(read("trace"), "enable\ndownload\nwait\ndownload\nopen\nsettings\n");
    write("installed");
    assert.match(String(setup("--stage-only", "--verbose").stderr), /profile is already installed/);
  });
});

test("MacBook setup rejects invalid URLs, overlapping runs, and mismatched profiles", { skip: bashUnavailable }, () => {
  useFixture(({ setup, read, exists }) => {
    const invalid = setup("--wallpaper-profile", "https://user:secret@setup.example.test/profile");
    assert.equal(invalid.status, 2, String(invalid.stderr));
    assert.doesNotMatch(String(invalid.stderr), /secret/);
    assert.equal(read("trace"), "");
    assert.ok(!exists("lock"));
  });
  useFixture(({ setup, read, exists, mkdir }) => {
    mkdir("lock");
    const busy = setup();
    assert.equal(busy.status, 4, String(busy.stderr));
    assert.ok(exists("lock"));
    assert.equal(read("trace"), "");
  });
  useFixture(({ setup, read, write, exists, cacheContents }) => {
    write("payload", "unexpected bytes");
    const bad = setup("--verbose");
    assert.equal(bad.status, 6, String(bad.stderr));
    assert.match(String(bad.stderr), /failed verification/);
    assert.equal(read("trace"), "enable\ndownload\n");
    assert.deepEqual(cacheContents(), []);
    assert.ok(!exists("lock"));
  });
});

test("MacBook setup leaves the original SSH config intact when validation fails", { skip: bashUnavailable }, () => {
  useFixture(({ setup, read, write, exists }) => {
    write("reject-ssh");
    const rejected = setup("--verbose");
    assert.equal(rejected.status, 5, String(rejected.stderr));
    assert.match(String(rejected.stderr), /rejected the candidate configuration/);
    assert.equal(read("sshd_config"), "# test config\n");
    assert.ok(!exists("lock"));
  });
});

test("MacBook setup verifies profile approval before check-in and prints static steps without a TTY", { skip: bashUnavailable }, () => {
  useFixture(({ setup, read, write, logs }) => {
    write("approve", "1");
    const token = "a".repeat(64);
    const approved = setup("--check-in-url", "https://setup.example.test/setup/macos-check-in", "--check-in-token", token);
    assert.equal(approved.status, 0, String(approved.stderr));
    assert.match(String(approved.stderr), /✔ Verify wallpaper profile installation/);
    assert.doesNotMatch(String(approved.stderr), /\x1b|⠋|Opened the verified/);
    const log = logs().join("\n");
    assert.match(log, /WallpaperWizard profile installation verified[\s\S]+server verified this device/);
    assert.ok(!log.includes(token));
    assert.equal(read("trace"), "enable\ndownload\nopen\nsettings\ncheck-in\n");
  });
});

test("MacBook setup leaves a profile staged when manual approval times out", { skip: bashUnavailable }, () => {
  useFixture(({ setup, exists, cacheContents, logs, read, write }) => {
    const timeout = setup("--profile-timeout", "1");
    assert.equal(timeout.status, 6, String(timeout.stderr));
    assert.match(String(timeout.stderr), /✖ Verify wallpaper profile installation failed .*Log:/);
    assert.match(logs().join("\n"), /Timed out waiting for profile installation/);
    assert.deepEqual(cacheContents(), ["WallpaperWizard-Test.mobileconfig"]);
    assert.ok(!exists("lock"));
    write("approve", "2");
    const retry = setup();
    assert.equal(retry.status, 0, String(retry.stderr));
    assert.match(String(retry.stderr), /Wallpaper profile installation verified/);
    assert.deepEqual(read("trace").split("\n").filter(line => line && line !== "wait"),
      ["enable", "download", "open", "settings", "open", "settings"]);
  });
});
