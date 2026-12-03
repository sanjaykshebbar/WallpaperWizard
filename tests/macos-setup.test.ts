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
    if [[ -f "$WW_TEST_ROOT/installed" ]]; then
      echo '_computerlevel[1] attribute: profileIdentifier: com.wallpaperwizard.test.wallpaper-lock'
    else
      echo 'There are no configuration profiles installed in the system domain'
    fi ;;
  sudo)
    while [[ "$1" != -- ]]; do shift; done
    shift
    "$@" ;;
  curl)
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
  launchctl) printf 'open\n' >> "$trace" ;;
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
}) => void): void {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ww-setup-test-"));
  try {
    const program = fs.readFileSync(new URL("../public/setup/macos.sh", import.meta.url), "utf8").replace(/\r\n/g, "\n");
    const pin = program.match(/^readonly profile_sha256='([0-9a-f]{64})'$/m)?.[1];
    assert.ok(pin);
    const bin = path.join(root, "bin");
    fs.mkdirSync(bin);
    const absoluteTools = [
      "/usr/bin/uname", "/usr/bin/id", "/usr/bin/stat", "/usr/sbin/system_profiler", "/usr/bin/xmllint",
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
    run({ write, mkdir: name => fs.mkdirSync(path.join(root, name)), read, exists, setup, cacheContents: () => fs.readdirSync(path.join(root, "cache")) });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test("MacBook dry-run previews every operation without writing or locking", { skip: bashUnavailable }, () => {
  useFixture(({ setup, read, exists }) => {
    const result = setup("--dry-run");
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
    const first = setup();
    assert.equal(first.status, 0, String(first.stderr));
    assert.match(String(first.stderr), /Retrying in 1\.\d{3}s/);
    assert.doesNotMatch(String(first.stderr), /secret-token/);
    assert.match(String(first.stderr), /processed=3 skipped=0 planned=0 errors=0 exit_code=0/);
    assert.equal(read("trace"), "enable\ndownload\nwait\ndownload\nopen\n");
    assert.match(read("sshd_config"), /^# WallpaperWizard discovery\nVersionAddendum WW_MACOS/);
    assert.deepEqual(cacheContents(), ["WallpaperWizard-Test.mobileconfig"]);
    assert.ok(!exists("lock"));

    const second = setup();
    assert.equal(second.status, 0, String(second.stderr));
    assert.match(String(second.stderr), /processed=0 skipped=3 planned=0 errors=0 exit_code=0/);
    assert.equal(read("trace"), "enable\ndownload\nwait\ndownload\nopen\n");
    write("installed");
    assert.match(String(setup().stderr), /profile is already installed/);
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
    const bad = setup();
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
    const rejected = setup();
    assert.equal(rejected.status, 5, String(rejected.stderr));
    assert.match(String(rejected.stderr), /rejected the candidate configuration/);
    assert.equal(read("sshd_config"), "# test config\n");
    assert.ok(!exists("lock"));
  });
});
