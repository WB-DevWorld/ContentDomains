#!/usr/bin/env bash
# Add a swap file to a host that has none (M-121: the shared production server has no swap,
# so one container's memory spike can make the kernel kill another app's process).
# Idempotent: safe to run again; it never resizes or removes existing swap and needs no reboot.
#
# Usage (as root): add-swap.sh [--size 4G] [--file /swapfile] [--swappiness 10] [--dry-run]
set -euo pipefail
size=4G; file=/swapfile; swappiness=10; dry_run=0
while [ $# -gt 0 ]; do
  case "$1" in
    --size) size="${2:-}"; shift;;
    --file) file="${2:-}"; shift;;
    --swappiness) swappiness="${2:-}"; shift;;
    --dry-run) dry_run=1;;
    *) echo "Unknown option $1" >&2; exit 2;;
  esac
  shift
done
[[ "$size" =~ ^[1-9][0-9]*G$ ]] || { echo "--size must be whole gigabytes, e.g. 4G" >&2; exit 2; }
[[ "$swappiness" =~ ^[0-9]+$ ]] && [ "$swappiness" -le 100 ] || { echo "--swappiness must be 0-100" >&2; exit 2; }
[[ "$file" == /* ]] || { echo "--file must be an absolute path" >&2; exit 2; }
log() { printf '%s\n' "$*"; }
run() { if [ "$dry_run" = 1 ]; then log "would run: $*"; else "$@"; fi; }
[ "$dry_run" = 1 ] || [ "$(id -u)" = 0 ] || { echo "Run as root (or use --dry-run)." >&2; exit 2; }

log "Swap now:"; swapon --show || true
if grep -qxF "$file" < <(swapon --show=NAME --noheadings); then
  log "$file is already active; leaving it as it is."
elif [ -e "$file" ]; then
  if [ "$(blkid -o value -s TYPE "$file" 2>/dev/null || true)" = swap ]; then
    run chmod 600 "$file"
    run swapon "$file"
    log "$file existed as swap and is now active."
  else
    echo "$file exists and is not a swap file; refusing to touch it." >&2; exit 1
  fi
else
  dir="$(dirname "$file")"
  fstype="$(stat -f -c %T "$dir")"
  case "$fstype" in btrfs|zfs|tmpfs) echo "$dir is on $fstype; a plain swap file is not safe there. Choose another --file." >&2; exit 1;; esac
  want_kb=$(( ${size%G} * 1024 * 1024 ))
  free_kb="$(df -Pk "$dir" | awk 'NR==2{print $4}')"
  # Keep at least 10 GB free for the apps after the swap file is made.
  [ "$free_kb" -ge $(( want_kb + 10 * 1024 * 1024 )) ] || { echo "Not enough free disk in $dir for $size swap plus 10 GB headroom." >&2; exit 1; }
  if [ "$dry_run" = 1 ]; then
    log "would create $file ($size), chmod 600, mkswap, swapon"
  else
    (umask 077; fallocate -l "$size" "$file" 2>/dev/null || dd if=/dev/zero of="$file" bs=1M count=$(( ${size%G} * 1024 )) status=none)
    chmod 600 "$file"
    mkswap "$file" >/dev/null
    swapon "$file"
    log "Created and enabled $file ($size)."
  fi
fi

# Survive reboots.
if awk -v f="$file" '$1==f && $3=="swap"{found=1} END{exit !found}' /etc/fstab; then
  log "/etc/fstab already lists $file."
else
  if [ "$dry_run" = 1 ]; then log "would append '$file none swap sw 0 0' to /etc/fstab"
  else cp -p /etc/fstab "/etc/fstab.bak-$(date -u +%Y%m%dT%H%M%SZ)"; printf '%s none swap sw 0 0\n' "$file" >> /etc/fstab; log "Added $file to /etc/fstab (backup kept)."; fi
fi

# Prefer RAM; use swap only under pressure.
conf=/etc/sysctl.d/90-matlao-swap.conf
if [ "$dry_run" = 1 ]; then log "would write vm.swappiness=$swappiness to $conf and load it"
else
  printf 'vm.swappiness=%s\n' "$swappiness" > "$conf"
  sysctl -q -p "$conf"
fi
log "Swap after:"; swapon --show || true
log "vm.swappiness=$(cat /proc/sys/vm/swappiness)"
