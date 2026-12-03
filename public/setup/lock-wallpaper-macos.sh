#!/bin/bash
# WallpaperWizard v1.5.0 preview. Desktop wallpaper locking is work in progress.
# Description: Lock the desktop wallpaper so only root / ithelpdesk can change it.
#   For every human account EXCEPT ithelpdesk, the wallpaper store is made root-owned and
#   system-immutable (schg), so the user (and the WindowServer running as them) cannot change it.
#   Run with sudo. Push the wallpaper you want BEFORE locking. Use "unlock" to reverse it.
# Usage:  sudo ./lock-wallpaper-macos.sh [lock|unlock]
set -euo pipefail

mode=${1:-lock}
case "$mode" in lock|unlock) ;; *) printf 'Usage: sudo %s [lock|unlock]\n' "$0" >&2; exit 2 ;; esac
[ "$(/usr/bin/id -u)" -eq 0 ] || { printf 'Run with sudo.\n' >&2; exit 1; }

# Wallpaper store locations across macOS versions; only the ones that exist are touched.
# shortcut: covers Ventura's Dock db and the Sonoma+ wallpaper store; add newer paths if Apple moves it again.
store_rel=(
  "Library/Application Support/com.apple.wallpaper/Store/Index.plist"
  "Library/Application Support/Dock/desktoppicture.db"
)

lock_file() {   # root-owned, read-only, system-immutable — only root can undo it
  /usr/bin/chflags noschg "$1" 2>/dev/null || true
  /usr/sbin/chown root:wheel "$1"
  /bin/chmod 444 "$1"
  /usr/bin/chflags schg "$1"
}
unlock_file() { # hand control back to the owning user
  owner=$2
  /usr/bin/chflags noschg "$1" 2>/dev/null || true
  /usr/sbin/chown "$owner":staff "$1"
  /bin/chmod 600 "$1"
}

printf '%sing the wallpaper for every account except ithelpdesk ...\n' "$(/usr/bin/tr '[:lower:]' '[:upper:]' <<<"${mode:0:1}")${mode:1}"

count=0
while read -r name uid; do
  [ "$uid" -ge 501 ] || continue          # skip system/service accounts
  [ "$name" != ithelpdesk ] || continue    # ithelpdesk stays in control
  home=$(/usr/bin/dscl . -read "/Users/$name" NFSHomeDirectory 2>/dev/null | /usr/bin/awk '{print $2}')
  [ -n "$home" ] && [ -d "$home" ] || continue
  for rel in "${store_rel[@]}"; do
    f="$home/$rel"
    [ -e "$f" ] || continue
    if [ "$mode" = lock ]; then lock_file "$f"; else unlock_file "$f" "$name"; fi
    printf '  %s  %s\n' "$mode" "$f"
    count=$((count + 1))
  done
done < <(/usr/bin/dscl . -list /Users UniqueID | /usr/bin/awk '{print $1, $2}')

printf '\n'
if [ "$mode" = lock ]; then
  printf 'Done (%s file(s) locked). Only root / ithelpdesk can change the wallpaper now.\n' "$count"
  printf 'To update it later: run this with "unlock", push the new wallpaper, then run "lock" again.\n'
  printf 'Note: a local administrator with sudo can still override this.\n'
else
  printf 'Done (%s file(s) unlocked). Users can change their wallpaper again.\n' "$count"
fi
