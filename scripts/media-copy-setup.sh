#!/usr/bin/env bash
# Switches on the second copy of members' files on this server (M-172), in one go.
#
#   media-copy-setup.sh            production (reads /etc/matlao/deploy-production.conf)
#   media-copy-setup.sh staging    staging (reads /etc/matlao/deploy.conf)
#
# Run it as root from the folder of the running release. It asks for the address, name and key of
# the new bucket, so that they never pass through a chat or a command line. Then it tries the key,
# writes the five MATLAO_MEDIA_COPY_S3_* settings, makes the first copy and starts the nightly one.
# When the key or the first copy does not work, the settings file is put back as it was.
# It restarts nothing and does not touch the original files. No release can start until it is done.
set -euo pipefail
umask 077
where="${1:-production}"
case "$where" in
  production) conf=/etc/matlao/deploy-production.conf; unit=matlao-prod-media-copy;;
  staging) conf=/etc/matlao/deploy.conf; unit=matlao-media-copy;;
  *) echo "Usage: media-copy-setup.sh [production|staging]" >&2; exit 2;;
esac
conf="${MATLAO_DEPLOY_CONF:-$conf}"
stop() { echo "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || [ -n "${MATLAO_SETUP_TEST:-}" ] || stop "Run this as root."
here="$(cd "$(dirname "$0")" && pwd)"
[ -r "$conf" ] || stop "$conf is not here. Is this the $where server?"
# shellcheck disable=SC1090
settings="$(set -a; . "$conf"; printf '%s' "${MATLAO_ENV_FILE:?}")"
# shellcheck disable=SC1090
state="$(set -a; . "$conf"; printf '%s' "${MATLAO_STATE_DIR:?}")"
[ -w "$settings" ] || stop "The settings file cannot be written."
envval() { sed -n "s/^$1=//p" "$settings" | tail -1 | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/"; }
[ -z "$(envval MATLAO_MEDIA_COPY_S3_BUCKET)" ] || stop "A second store is already set. Nothing was changed."

ask() { # name, question, hidden?, default
  local answer=""
  printf '%s' "$2" >&2
  if [ "$3" = hidden ]; then IFS= read -rs answer || true; echo >&2; else IFS= read -r answer || true; fi
  answer="${answer:-${4:-}}"
  [[ "$answer" =~ ^[A-Za-z0-9._:/+=@-]+$ ]] || stop "That is empty or has a character that does not belong in it. Nothing was changed."
  printf -v "$1" '%s' "$answer"
}
endpoint="" region="" bucket="" key="" secret=""
echo "The second store for $where. The secret key is not shown while you paste it." >&2
ask endpoint "1. Address (https://...): " shown
ask region "2. Region (Enter for auto): " shown auto
ask bucket "3. Bucket name: " shown
ask key "4. Key id: " shown
ask secret "5. Secret key: " hidden
[[ "$endpoint" =~ ^https:// ]] || stop "The address must begin with https://. Nothing was changed."
for other in B2_BUCKET R2_BUCKET MATLAO_BACKUP_S3_BUCKET; do
  [ "$bucket" != "$(envval "$other")" ] || stop "That bucket is already used for something else ($other). Nothing was changed."
done
for other in B2_ACCESS_KEY_ID R2_ACCESS_KEY_ID; do
  [ "$key" != "$(envval "$other")" ] || stop "That key is already used for something else ($other). Nothing was changed."
done

# A release rewrites the same settings file. Neither may run during the other, or one would undo it.
exec 9>"$state/deploy.lock"; flock -n 9 || stop "A release is running. Nothing was changed. Try again in a few minutes."
before="$(mktemp "$settings.before-media-copy.XXXXXX")"
cat "$settings" > "$before"
done=0
undo() {
  local rc=$?
  [ "$done" = 1 ] && return
  # Written into the same file, so that its owner and rights stay.
  cat "$before" > "$settings"; rm -f -- "$before"
  echo "The settings file is as it was. The second copy is NOT on." >&2
  exit "$([ "$rc" = 0 ] && echo 1 || echo "$rc")"
}
trap undo EXIT
{ grep -v '^MATLAO_MEDIA_COPY_S3_' "$before" || true
  printf 'MATLAO_MEDIA_COPY_S3_%s\n' "ENDPOINT=$endpoint" "REGION=$region" "BUCKET=$bucket" "ACCESS_KEY_ID=$key" "SECRET_ACCESS_KEY=$secret"
} > "$before.new"
cat "$before.new" > "$settings"; rm -f -- "$before.new"
unset secret

echo "Counting what there is to copy." >&2
MATLAO_DEPLOY_CONF="$conf" bash "$here/media-copy.sh" --check
echo "Making the first copy. This can take a while." >&2
MATLAO_MEDIA_COPY_FIRST=1 MATLAO_DEPLOY_CONF="$conf" bash "$here/media-copy.sh"
sbin="${MATLAO_SETUP_SBIN:-/usr/local/sbin}"; units="${MATLAO_SETUP_UNITS:-/etc/systemd/system}"
install -m 0750 "$here/media-copy.sh" "$sbin/matlao-media-copy"
install -m 0644 "$here/../ops/systemd/$unit.service" "$here/../ops/systemd/$unit.timer" "$units/"
systemctl daemon-reload
systemctl enable --now "$unit.timer"
done=1
rm -f -- "$before"
echo "SECOND COPY ON for $where. It runs every night at 03:30 UTC and reports to Admin > Alerts."
