#!/bin/bash
# WallpaperWizard MacBook setup. Compatible with the Bash included with macOS.
set -euo pipefail
export LC_ALL=C
umask 077

readonly version=1.6.0
readonly device_account=ithelpdesk
readonly discovery_marker='WW_MACOS_SHA256_987ead801447509838f013e86c3cefee3ea3a8f02593f3dcf342937ca9071bb1'
readonly profile_id='com.wallpaperwizard.test.wallpaper-lock'
readonly profile_sha256='135c91be983e46721bbc26c7e188287eee0599f4c932a10c84d543da2741abe9'

ssh_config=${WW_MAC_SETUP_SSH_CONFIG:-/etc/ssh/sshd_config}
lock_dir=${WW_MAC_SETUP_LOCK_DIR:-/var/db/wallpaperwizard-macos-setup.lock}
profile_url=${WW_MAC_SETUP_PROFILE_URL:-}
profile_dir=${WW_MAC_SETUP_PROFILE_DIR:-}
attempts=${WW_MAC_SETUP_ATTEMPTS:-4}
profile_timeout=${WW_MAC_SETUP_PROFILE_TIMEOUT:-300}
check_in_url=''
check_in_token=''
dry_run=0 verbose=0 stage_only=0 close_terminal=0
processed=0 skipped=0 planned=0 errors=0
lock_owned=0 config_temp='' profile_temp='' desktop_user='' desktop_uid=''
remote_login='' ssh_addendum='' needs_keys=0
log_file='' step_pid='' step_report='' cursor_hidden=0 step_worker=0

log() {
  local line
  line=$(printf '%s | %s | %s' "$(/bin/date -u '+%Y-%m-%dT%H:%M:%SZ')" "$1" "$2")
  printf '%s\n' "$line" >&2
  if [[ -n "$log_file" ]] && (( !step_worker )); then
    printf '%s\n' "$line" >> "$log_file"
  fi
}

fail() {
  errors=$((errors + 1))
  log ERROR "$2"
  exit "$1"
}

desktop_run() { /usr/bin/sudo -n -H -u "$desktop_user" -- "$@"; }

restore_cursor() {
  if (( cursor_hidden )); then
    printf '\r\033[K'
    /usr/bin/tput cnorm 2>/dev/null || true
    cursor_hidden=0
  fi
}

cleanup_worker_files() {
  local status=0
  if [[ -n "$profile_temp" ]] && ! desktop_run /bin/rm -f "$profile_temp"; then
    log ERROR 'Unable to clean up the profile download.'
    errors=$((errors + 1))
    status=6
  fi
  if [[ -n "$config_temp" ]] && ! /bin/rm -f "$config_temp"; then
    log ERROR 'Unable to clean up the SSH configuration candidate.'
    errors=$((errors + 1))
    if (( status == 0 )); then status=5; fi
  fi
  return "$status"
}

cleanup() {
  local status=$?
  trap - EXIT
  trap '' INT HUP TERM
  restore_cursor
  if [[ -n "$step_pid" ]]; then
    kill -TERM "$step_pid" 2>/dev/null || true
    wait "$step_pid" 2>/dev/null || true
  fi
  if [[ -n "$step_report" ]]; then
    if ! /bin/rm -f "$step_report"; then
      errors=$((errors + 1))
      log ERROR 'Unable to clean up the setup step report.'
      if (( status == 0 )); then status=4; fi
    fi
  fi
  if (( lock_owned )) && ! /bin/rmdir "$lock_dir"; then
    log ERROR 'Unable to release the setup lock.'
    errors=$((errors + 1))
    if (( status == 0 )); then status=4; fi
  fi
  if (( status != 0 && errors == 0 )); then
    log ERROR "Setup interrupted or failed unexpectedly (exit $status)."
    errors=1
  fi
  log INFO "summary runtime_seconds=$SECONDS processed=$processed skipped=$skipped planned=$planned errors=$errors exit_code=$status"
  exit "$status"
}

finish_step() {
  local status=$? cleanup_status=0
  trap - EXIT
  trap '' INT HUP TERM
  cleanup_worker_files || cleanup_status=$?
  if (( status == 0 )); then status=$cleanup_status; fi
  printf '%s %s %s\n' "$processed" "$skipped" "$errors" > "$step_report" || exit 4
  exit "$status"
}

step_worker_run() {
  step_worker=1
  trap finish_step EXIT
  trap 'exit 143' TERM
  trap 'exit 129' HUP
  "$@"
}

run_step() {
  local label=$1 status=0 frame=0 next_processed next_skipped next_errors suffix=''
  local -a spinner=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
  shift
  if (( dry_run )); then
    "$@"
    return
  fi

  if (( verbose )); then
    (step_worker_run "$@") > >(/usr/bin/tee -a "$log_file" >&2) 2>&1 &
  else
    (step_worker_run "$@") >> "$log_file" 2>&1 &
  fi
  step_pid=$!
  if [[ -t 1 && "${TERM:-dumb}" != dumb ]] && (( !verbose )) && /usr/bin/tput civis 2>/dev/null; then
    cursor_hidden=1
    while kill -0 "$step_pid" 2>/dev/null; do
      printf '\r\033[K%s %s' "${spinner[frame]}" "$label"
      frame=$(((frame + 1) % ${#spinner[@]}))
      /bin/sleep 0.1
    done
  else
    log INFO "$label"
  fi

  wait "$step_pid" || status=$?
  step_pid=''
  restore_cursor
  if [[ -f "$step_report" ]] && read -r next_processed next_skipped next_errors < "$step_report"; then
    if (( next_skipped > skipped && next_processed == processed )); then suffix=' (skipped)'; fi
    processed=$next_processed skipped=$next_skipped errors=$next_errors
    /bin/rm -f "$step_report"
  elif (( status == 0 )); then
    status=4
  fi
  if (( status != 0 )); then
    log ERROR "✖ $label failed (exit $status). Log: $log_file"
    exit "$status"
  fi
  log INFO "✔ $label$suffix"
}

usage() {
  printf 'WallpaperWizard MacBook setup v%s\n\n' "$version"
  /bin/cat <<'HELP'
Usage: sudo /bin/bash macos.sh [options]

  --dry-run                Inspect the Mac and preview changes without applying them.
  --wallpaper-profile URL  Open the verified test profile and wait for manual installation.
  --profile-timeout N      Time to wait for installation, in seconds (default: 300).
  --stage-only             Open the profile and return without waiting for installation.
  --close-terminal         Wait five seconds after verification before the launcher exits.
  --check-in-url URL        Send a verification request to the setup server after installation.
  --check-in-token TOKEN    Short-lived setup token copied from Push Settings.
  --verbose                Stream detailed step output as well as saving it to the log.
  --ssh-config PATH        OpenSSH config (default: /etc/ssh/sshd_config).
  --lock-dir PATH          Setup lock directory (default: /var/db/wallpaperwizard-macos-setup.lock).
  --profile-dir PATH       Profile cache (default: invoking user's ~/Library/Caches/WallpaperWizard).
  --attempts N             Profile download attempts, 1–6 (default: 4).
  --help                   Show usage.
  --version                Show the setup version.

Environment defaults: WW_MAC_SETUP_SSH_CONFIG, WW_MAC_SETUP_LOCK_DIR,
WW_MAC_SETUP_PROFILE_URL, WW_MAC_SETUP_PROFILE_DIR, WW_MAC_SETUP_ATTEMPTS,
WW_MAC_SETUP_PROFILE_TIMEOUT.
CLI options take precedence. URLs with credentials, queries, or fragments are rejected.

Requires a MacBook, macOS system tools, sudo, and a local ithelpdesk
administrator. For profile staging, run sudo from your signed-in desktop account.
Complete profile installation in Device Management using macOS's approval dialog.

Exit codes: 0 success, 2 invalid arguments, 3 failed preflight, 4 lock error,
5 SSH setup error, 6 profile error. Signals use their standard shell exit codes.
HELP
}

parse_options() {
  while (( $# )); do
    case "$1" in
      --help) usage; exit 0 ;;
      --version) printf '%s\n' "$version"; exit 0 ;;
      --dry-run) dry_run=1; shift; continue ;;
      --verbose) verbose=1; shift; continue ;;
      --stage-only) stage_only=1; shift; continue ;;
      --close-terminal) close_terminal=1; shift; continue ;;
      --wallpaper-profile|--ssh-config|--lock-dir|--profile-dir|--attempts|--profile-timeout|--check-in-url|--check-in-token)
        [[ $# -ge 2 && -n "$2" && "$2" != --* ]] || fail 2 'A setup option is missing its value. Run with --help.'
        case "$1" in
          --wallpaper-profile) profile_url=$2 ;;
          --ssh-config) ssh_config=$2 ;;
          --lock-dir) lock_dir=$2 ;;
          --profile-dir) profile_dir=$2 ;;
          --attempts) attempts=$2 ;;
          --profile-timeout) profile_timeout=$2 ;;
          --check-in-url) check_in_url=$2 ;;
          --check-in-token) check_in_token=$2 ;;
        esac
        shift 2
        ;;
      *) fail 2 'Unknown setup option. Run with --help.' ;;
    esac
  done
}

absolute_path() { [[ "$1" == /* && "$1" != / && ! "$1" =~ [[:cntrl:]] ]]; }

require_tools() {
  local tool
  for tool in "$@"; do
    [[ -x "$tool" ]] || fail 3 "Missing macOS system tool: ${tool##*/}."
  done
}

secure_system_path() {
  local name=${1##*/} parent=${1%/*} physical current metadata mode
  [[ -n "$name" && "$name" != . && "$name" != .. ]] || return 1
  physical=$(cd -P -- "${parent:-/}" && pwd -P) || return 1
  current=$physical
  while :; do
    metadata=$(/usr/bin/stat -f '%u:%Lp' "$current") || return 1
    [[ "$metadata" =~ ^0:([0-7]{3,4})$ ]] || return 1
    mode=${BASH_REMATCH[1]}
    (( (8#$mode & 022) == 0 )) || return 1
    [[ "$current" == / ]] && break
    current=${current%/*}
    current=${current:-/}
  done
  printf '%s/%s\n' "${physical%/}" "$name"
}

validate_options() {
  local url_pattern='^https?://([A-Za-z0-9.-]+|\[[A-Fa-f0-9:.]+\])(:[0-9]{1,5})?/[^[:space:][:cntrl:]?#]*$'
  [[ "$attempts" =~ ^[1-6]$ ]] || fail 2 'Download attempts must be an integer from 1 to 6.'
  if ! [[ "$profile_timeout" =~ ^[0-9]{1,4}$ ]] || (( 10#$profile_timeout < 1 || 10#$profile_timeout > 1800 )); then
    fail 2 'The profile installation timeout must be from 1 to 1800 seconds.'
  fi
  profile_timeout=$((10#$profile_timeout))
  if (( close_terminal )) && { [[ -z "$profile_url" ]] || (( stage_only )); }; then
    fail 2 'Closing the Terminal requires verification of a WallpaperWizard profile.'
  fi
  if [[ -n "$check_in_url" || -n "$check_in_token" ]]; then
    if [[ -z "$profile_url" || ! "$check_in_url" =~ $url_pattern || ! "$check_in_token" =~ ^[a-f0-9]{64}$ ]] || (( stage_only )); then
      fail 2 'Check-in requires a profile, the setup server URL, and a valid setup token.'
    fi
  fi
  if ! absolute_path "$ssh_config" || ! absolute_path "$lock_dir"; then
    fail 2 'The SSH config and lock directory must be absolute paths.'
  fi
  if [[ -n "$profile_dir" ]]; then
    absolute_path "$profile_dir" || fail 2 'The profile cache directory must be an absolute path.'
  fi
  if [[ -n "$profile_url" ]]; then
    [[ "$profile_url" =~ $url_pattern ]] ||
      fail 2 'Use an HTTP(S) profile URL with no credentials, query, or fragment.'
  fi
}

preflight() {
  local model uid identity
  [[ "$(/usr/bin/uname -s)" == Darwin && "$(/usr/bin/id -u)" == 0 ]] ||
    fail 3 'Run setup with sudo in Terminal on the MacBook you want to enroll.'
  require_tools /usr/sbin/system_profiler /usr/sbin/systemsetup /usr/sbin/sshd \
    /usr/bin/ssh-keygen /usr/bin/xmllint /usr/bin/dscl /usr/bin/stat /usr/bin/mktemp
  ssh_config=$(secure_system_path "$ssh_config") ||
    fail 3 'The SSH config must be in an administrator-owned directory with secure permissions.'
  lock_dir=$(secure_system_path "$lock_dir") ||
    fail 3 'The lock must be in an administrator-owned directory with secure permissions.'
  [[ -f "$ssh_config" && ! -L "$ssh_config" && "$(/usr/bin/stat -f '%u:%Lp' "$ssh_config")" =~ ^0:([0-7]{3,4})$ ]] ||
    fail 3 'The SSH config must be a regular root-owned file.'
  local config_mode=${BASH_REMATCH[1]}
  (( (8#$config_mode & 022) == 0 )) || fail 3 'The SSH config is writable by other accounts.'

  model=$(/usr/sbin/system_profiler SPHardwareDataType -xml 2>/dev/null |
    /usr/bin/xmllint --nonet --xpath \
      'string((//key[.="machine_name"]/following-sibling::string[1])[1])' - 2>/dev/null) ||
    fail 3 'Unable to determine the Mac model.'
  case "$model" in MacBook|MacBook\ *) ;; *) fail 3 'WallpaperWizard setup requires a MacBook.' ;; esac

  uid=$(/usr/bin/dscl /Local/Default -read "/Users/$device_account" UniqueID 2>/dev/null |
    /usr/bin/awk '$1 == "UniqueID:" { print $2 }') ||
    fail 3 'The local ithelpdesk administrator account is missing.'
  identity=$(/usr/bin/id -u "$device_account" 2>/dev/null) ||
    fail 3 'The local ithelpdesk administrator account is unavailable.'
  [[ "$uid" =~ ^[1-9][0-9]*$ && "$identity" == "$uid" ]] ||
    fail 3 'The login account must resolve to the local ithelpdesk account.'
  /usr/bin/id -Gn "$device_account" | /usr/bin/awk '{for(i=1;i<=NF;i++) if ($i=="admin") found=1} END{exit !found}' ||
    fail 3 'The local ithelpdesk account must belong to the administrators group.'

  desktop_user=${SUDO_USER:-}
  desktop_uid=${SUDO_UID:-}
  if [[ -n "$desktop_user" && "$desktop_uid" =~ ^[1-9][0-9]*$ ]] &&
    [[ "$(/usr/bin/id -u "$desktop_user" 2>/dev/null)" == "$desktop_uid" ]]; then
    :
  else
    desktop_user='' desktop_uid=''
  fi
  if [[ -n "$profile_url" ]]; then
    require_tools /usr/bin/curl /usr/bin/shasum /usr/bin/profiles /usr/bin/sudo /bin/launchctl /usr/bin/open
    [[ -n "$desktop_user" ]] || fail 3 'Run profile setup with sudo from your signed-in desktop account.'
    if [[ -z "$profile_dir" ]]; then
      local home_dir
      home_dir=$(desktop_run /usr/bin/printenv HOME) ||
        fail 3 'Unable to resolve the desktop account home directory.'
      absolute_path "$home_dir" || fail 3 'The desktop home directory is invalid.'
      profile_dir="$home_dir/Library/Caches/WallpaperWizard"
    fi
  fi
}

read_remote_login() {
  local state
  state=$(/usr/sbin/systemsetup -getremotelogin 2>/dev/null) ||
    fail 5 'Unable to read the Remote Login state.'
  if [[ "$state" =~ :[[:space:]]*On[[:space:]]*$ ]]; then
    remote_login=on
  elif [[ "$state" =~ :[[:space:]]*Off[[:space:]]*$ ]]; then
    remote_login=off
  else
    fail 5 'Remote Login returned an unrecognized state.'
  fi
}

read_sshd() {
  local effective
  if effective=$(/usr/sbin/sshd -T -f "$ssh_config" 2>&1); then
    ssh_addendum=$(printf '%s\n' "$effective" | /usr/bin/sed -n 's/^versionaddendum //p')
    needs_keys=0
  elif [[ "$effective" == *'no hostkeys available'* ]]; then
    needs_keys=1
  else
    fail 5 'Unable to read the active SSH settings. Validate them with sshd -t.'
  fi
}

skip() { skipped=$((skipped + 1)); log INFO "$1"; }
plan() { planned=$((planned + 1)); log PLAN "$1"; }
done_step() { processed=$((processed + 1)); log INFO "$1"; }

open_desktop() {
  [[ -n "$desktop_user" ]] &&
    /bin/launchctl asuser "$desktop_uid" /usr/bin/sudo -n -u "$desktop_user" -- /usr/bin/open "$1" >/dev/null 2>&1
}

open_wallpaper_profile() {
  local settings
  open_desktop "$1" || return 1
  case "$(/usr/bin/sw_vers -productVersion)" in
    10.*|11.*|12.*) settings='x-apple.systempreferences:com.apple.preferences.configurationprofiles' ;;
    *) settings='x-apple.systempreferences:com.apple.Profiles-Settings.extension' ;;
  esac
  open_desktop "$settings" || true
}

enable_remote_login() {
  if [[ "$remote_login" == on ]]; then
    skip 'Remote Login is already enabled.'
  elif (( dry_run )); then
    plan 'Enable Remote Login. Open the Full Disk Access settings only if macOS requests approval.'
  else
    local result settings_url
    result=$(/usr/sbin/systemsetup -setremotelogin on 2>&1) || true
    if [[ "$result" == *'Full Disk Access'* ]]; then
      case "$(/usr/bin/sw_vers -productVersion)" in
        10.*|11.*|12.*) settings_url='x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles' ;;
        *) settings_url='x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Privacy_AllFiles' ;;
      esac
      open_desktop "$settings_url" || true
      fail 5 'Approve Terminal in Privacy & Security > Full Disk Access, then relaunch Terminal and rerun setup. Remote Login can also be enabled in Sharing settings.'
    fi
    read_remote_login
    [[ "$remote_login" == on ]] ||
      fail 5 'Remote Login is still off. Enable it in System Settings > General > Sharing and allow ithelpdesk.'
    done_step 'Enabled Remote Login. Confirm ithelpdesk is allowed in Sharing settings.'
  fi
}

configure_discovery_marker() {
  if (( needs_keys && !dry_run )); then
    /usr/bin/ssh-keygen -A >/dev/null 2>&1 || fail 5 'Unable to generate missing SSH host keys.'
    read_sshd
    (( needs_keys == 0 )) || fail 5 'No usable SSH host keys are available.'
  fi
  case " $ssh_addendum " in
    *" $discovery_marker "*) skip 'SSH already advertises the WallpaperWizard discovery marker.'; return ;;
  esac
  if (( dry_run )); then
    plan 'Generate missing SSH host keys if needed, validate a temporary discovery configuration, and replace the SSH config atomically.'
    return
  fi
  config_temp=$(/usr/bin/mktemp "${ssh_config%/*}/.wallpaperwizard-sshd.XXXXXX") ||
    fail 5 'Unable to create a temporary SSH config.'
  /bin/cp -p "$ssh_config" "$config_temp" || fail 5 'Unable to preserve the SSH config permissions.'
  if ! {
    printf '# WallpaperWizard discovery\nVersionAddendum %s' "$discovery_marker"
    if [[ -n "$ssh_addendum" && "$ssh_addendum" != none ]]; then printf ' %s' "$ssh_addendum"; fi
    printf '\n\n'
    /bin/cat "$ssh_config"
  } > "$config_temp"; then
    fail 5 'Unable to write the candidate SSH config.'
  fi
  /usr/sbin/sshd -t -f "$config_temp" >/dev/null 2>&1 || fail 5 'SSH rejected the candidate configuration. The original config is intact.'
  /bin/mv -f "$config_temp" "$ssh_config" || fail 5 'Unable to activate the validated SSH config.'
  config_temp=''
  done_step 'Configured the WallpaperWizard SSH discovery marker.'
}

profile_installed() {
  local listing
  if ! listing=$(/usr/bin/profiles list -type configuration 2>&1); then
    [[ "$listing" == *'no configuration profiles'* ]] && return 1
    return 2
  fi
  printf '%s\n' "$listing" | /usr/bin/awk -v id="$profile_id" '$NF == id {found=1} END{exit !found}'
}

verify_profile() {
  local downloaded_sha256
  downloaded_sha256=$(desktop_run /usr/bin/shasum -a 256 "$1" 2>/dev/null |
    /usr/bin/awk '{print $1}') || return 1
  [[ "$downloaded_sha256" = "$profile_sha256" ]]
}

download_profile() {
  local attempt=1 code status delay
  while (( attempt <= attempts )); do
    status=0
    code=$(desktop_run /usr/bin/curl -q --fail --silent --proto '=http,https' \
      --connect-timeout 8 --max-time 20 --max-filesize 65536 --write-out '%{http_code}' \
      --output "$profile_temp" -- "$profile_url" 2>/dev/null) || status=$?
    if [[ "$status" == 0 && "$code" == 200 ]]; then return 0; fi
    case "$status:$code" in
      5:*|6:*|7:*|18:*|28:*|35:*|52:*|55:*|56:*|22:408|22:429|22:500|22:502|22:503|22:504) ;;
      *) fail 6 "Profile download failed (curl=$status HTTP=${code:-unknown})." ;;
    esac
    (( attempt < attempts )) || fail 6 "Profile download exhausted $attempts attempts (curl=$status HTTP=${code:-unknown})."
    delay=$(printf '%s.%03d' "$((1 << (attempt - 1)))" "$((RANDOM % 1000))")
    log WARN "Transient profile download failure (attempt $attempt/$attempts). Retrying in ${delay}s."
    /bin/sleep "$delay"
    attempt=$((attempt + 1))
  done
}

stage_wallpaper_profile() {
  if [[ -z "$profile_url" ]]; then
    skip 'Wallpaper profile staging was not requested.'
    return
  fi
  local installed_status=0 profile_file="$profile_dir/WallpaperWizard-Test.mobileconfig"
  profile_installed || installed_status=$?
  case "$installed_status" in
    0) skip 'The removable WallpaperWizard test profile is already installed.'; return ;;
    1) ;;
    *) fail 6 'Unable to check the installed configuration profiles.' ;;
  esac
  if desktop_run /bin/test -f "$profile_file" && verify_profile "$profile_file"; then
    skip 'The verified test profile is already staged.'
    if (( !dry_run && !stage_only )); then
      open_wallpaper_profile "$profile_file" || log WARN 'Unable to open the cached test profile automatically.'
    fi
  elif (( dry_run )); then
    plan 'Create the desktop user cache, download and verify the test profile, then open it for manual approval.'
    return
  else
    desktop_run /bin/mkdir -p -m 700 "$profile_dir" || fail 6 'Unable to create the profile cache directory.'
    profile_temp=$(desktop_run /usr/bin/mktemp "$profile_dir/.profile.XXXXXX") ||
      fail 6 'Unable to create a temporary profile file.'
    download_profile
    verify_profile "$profile_temp" || fail 6 'The downloaded wallpaper test profile failed verification.'
    desktop_run /bin/mv -fh "$profile_temp" "$profile_file" || fail 6 'Unable to stage the verified test profile.'
    profile_temp=''
    if open_wallpaper_profile "$profile_file"; then
      done_step 'Opened the verified test profile for review.'
    else
      done_step 'Staged the verified test profile.'
      log WARN "Open the staged profile from your signed-in desktop: $profile_file"
    fi
  fi
  log INFO 'Finish in System Settings > General > Device Management. Review the test profile, click Install, and authenticate if prompted.'
}

wait_for_profile() {
  local deadline=$((SECONDS + profile_timeout)) installed_status
  while :; do
    installed_status=0
    profile_installed || installed_status=$?
    case "$installed_status" in
      0) done_step 'WallpaperWizard profile installation verified.'; return ;;
      1) ;;
      *) fail 6 'Unable to verify the installed profile.' ;;
    esac
    (( SECONDS < deadline )) ||
      fail 6 'Timed out waiting for profile installation. You can finish in Device Management and rerun setup.'
    /bin/sleep 1
  done
}

report_check_in() {
  local code
  if code=$(printf 'header = "Authorization: Bearer %s"\n' "$check_in_token" |
    desktop_run /usr/bin/curl -q --config - --silent --proto '=http,https' \
      --request POST --connect-timeout 5 --max-time 20 --output /dev/null --write-out '%{http_code}' \
      -- "$check_in_url" 2>/dev/null) && [[ "$code" == 200 ]]; then
    done_step 'The WallpaperWizard server verified this device for review.'
  else
    skip "Server check-in was unavailable (HTTP ${code:-unknown})."
  fi
}

main() {
  parse_options "$@"
  validate_options
  preflight
  log INFO "WallpaperWizard MacBook setup v$version (dry_run=$dry_run)."

  if (( dry_run == 0 )); then
    /bin/mkdir -m 700 "$lock_dir" 2>/dev/null ||
      fail 4 'Unable to acquire the setup lock. Check for another run before removing a stale lock.'
    lock_owned=1
    step_report="$lock_dir/step-result"
    log_file=$(/usr/bin/mktemp "${lock_dir%/*}/wallpaperwizard-macos-setup.log.XXXXXX") ||
      fail 4 'Unable to create the setup log.'
  fi

  read_remote_login
  read_sshd
  run_step 'Check Remote Login' enable_remote_login
  run_step 'Configure SSH discovery' configure_discovery_marker
  run_step 'Prepare the wallpaper profile' stage_wallpaper_profile

  if (( dry_run )); then
    if [[ -n "$profile_url" ]] && (( !stage_only )); then
      plan 'Wait for manual approval and verify profile installation.'
    fi
    if [[ -n "$check_in_url" ]]; then
      plan 'Check in with the WallpaperWizard server after verification.'
    fi
    log INFO 'Dry-run finished.'
    return
  fi
  if [[ -n "$profile_url" ]] && (( !stage_only )); then
    log INFO "Install the profile in Device Management or Profiles. To open it manually: $profile_dir/WallpaperWizard-Test.mobileconfig"
    run_step 'Verify wallpaper profile installation' wait_for_profile
    log INFO 'Wallpaper profile installation verified.'
    if [[ -n "$check_in_url" ]]; then
      run_step 'Check in with WallpaperWizard' report_check_in
    fi
    if (( close_terminal )) && [[ -t 1 ]]; then
      log INFO 'Setup succeeded. Closing the setup shell in five seconds.'
      /bin/sleep 5
    fi
  fi
}

if [[ "${BASH_SOURCE[0]:-}" == "$0" || -z "${BASH_SOURCE[0]:-}" ]]; then
  trap cleanup EXIT
  trap 'exit 130' INT
  trap 'exit 129' HUP
  trap 'exit 143' TERM
  main "$@"
fi
