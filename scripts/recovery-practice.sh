#!/usr/bin/env bash
# Practises the worst day with a REAL backup on a new, empty, rented server (M-172, TD-73), and
# writes down the time. Read docs/knowledge/INCIDENT_AND_RECOVERY.md, "Practise with a real backup".
#
#   recovery-practice.sh [--release <40-character commit>]
#
# It asks for the address, name and key of the backup bucket and for the backup password, which
# should come from the owner's password manager: that they are there is half of what this proves.
# Then it installs Docker when it is missing, downloads the newest backup and the release that
# matlao.com runs, brings the site back with recover.sh, looks at it, and wipes everything it made.
# On a server that has Matlao's settings, containers, or something that answers on a web or database port, it changes nothing and says REFUSED.
#   --release   the commit to bring back, when matlao.com cannot say which one it runs
#
# The practice copy holds members' real data, so it is kept in: it has no way out to the internet,
# no address of its own, no worker and no key of any service. Nothing it does reaches a member, a
# payment, an email address or a phone. From the backup bucket it only reads.
# Ends with "RECOVERY PRACTICE PASS ..." or "RECOVERY PRACTICE STOPPED while ...". Then delete the
# server at the provider: it costs money until it is deleted, also when it is switched off.
#
# For the automatic rehearsal only: MATLAO_PRACTICE_TEST=1 allows other containers on the computer,
# and MATLAO_PRACTICE_RELEASE_DIR, _API_IMAGE, _WEB_IMAGE and _NETWORK replace what is downloaded.
set -euo pipefail
umask 077
release=""
while [ $# -gt 0 ]; do case "$1" in --release) release="${2:-}"; shift;; *) echo "Unknown option $1" >&2; exit 2;; esac; shift; done
[[ -z "$release" || "$release" =~ ^[0-9a-f]{40}$ ]] || { echo "--release needs the full 40-character commit." >&2; exit 2; }
project=matlao-practice; proxy=matlao-practice-proxy
repository=https://github.com/WB-DevWorld/ContentDomains.git
images=ghcr.io/wb-devworld; site=https://matlao.com
testing="${MATLAO_PRACTICE_TEST:-0}"
step="checking this server"; work=""; mine=0; empty=0; begun="$(date +%s)"
stop() { echo "$*" >&2; exit 1; }
say() { printf '%s +%ss %s\n' "$(date -u +%T)" "$(( $(date +%s) - begun ))" "$*"; }
wipe() {
  [ "$mine" = 1 ] || return 0
  local left
  left="$(docker ps -aq --filter "label=com.docker.compose.project=$project")"
  # shellcheck disable=SC2086
  [ -z "$left" ] || docker rm -f -v $left >/dev/null 2>&1 || true
  docker volume rm "${project}_postgres_data" >/dev/null 2>&1 || true
  docker network rm "${project}_internal" "$proxy" >/dev/null 2>&1 || true
  # Members' data: say that it is gone only when it is.
  [ -z "$(docker ps -aq --filter "label=com.docker.compose.project=$project")$(docker volume ls -q --filter "name=^${project}_")" ]
}
finish() {
  local rc=$? left=""
  wipe || left=1
  [ -z "$work" ] || rm -rf -- "$work"
  [ "$rc" != 0 ] || return 0
  if [ "$empty" = 0 ]; then echo "RECOVERY PRACTICE REFUSED. This is not an empty practice server. Nothing was changed. Do NOT delete this server."; return 0; fi
  printf 'RECOVERY PRACTICE STOPPED while %s, seconds=%s\n' "$step" "$(( $(date +%s) - begun ))"
  if [ -n "$left" ]; then echo "Some of the practice copy may still be here, with members' data in it. Delete the server you rented for this practice now."
  else echo "What it made here is gone again. You can run it once more, or delete the server you rented for this practice."; fi
}
trap finish EXIT

# 1. Only ever on an empty server.
[ ! -e /etc/matlao ] || stop "This server has Matlao's settings (/etc/matlao). The practice needs a new, empty server."
if command -v docker >/dev/null 2>&1; then
  docker info >/dev/null 2>&1 || stop "Docker is here but does not answer, so this script cannot see whether the server is empty."
  [ "$testing" = 1 ] || [ -z "$(docker ps -aq)$(docker volume ls -q)" ] || stop "This server already has containers or data. The practice needs a new, empty server."
  [ -z "$(docker ps -aq --filter "label=com.docker.compose.project=$project")$(docker volume ls -q --filter "name=^${project}_")" ] || stop "An earlier practice is still here. Use a new server."
fi
# A site or a database can run without Docker too. A new server listens on nothing but its own sign-in.
if [ "$testing" != 1 ]; then
  for port in 80 443 3000 3306 5432 8080; do
    ! (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null || stop "Something already answers on port $port here. The practice needs a new, empty server."
  done
fi
empty=1
[ "$testing" = 1 ] || [ "$(id -u)" = 0 ] || stop "Run this as root."
[ "$(df -Pk / | awk 'NR==2 {print $4}')" -gt 10000000 ] || stop "The practice needs at least 10 GB of free disk. Rent a larger server."

# 2. What the owner has to bring. Nothing typed here is shown, kept or put on a command line.
step="reading the answers"
ask() { # name, question, hidden?, default
  local answer=""
  printf '%s' "$2" >&2
  if [ "$3" = hidden ]; then IFS= read -rs answer || true; echo >&2; else IFS= read -r answer || true; fi
  # A space or line end that came along with the paste is not part of the answer.
  answer="${answer#"${answer%%[![:space:]]*}"}"; answer="${answer%"${answer##*[![:space:]]}"}"
  answer="${answer:-${4:-}}"
  [ -n "$answer" ] || stop "This answer is needed."
  printf -v "$1" '%s' "$answer"
}
plain() { [[ "$1" =~ ^[A-Za-z0-9._:/+=@-]+$ ]] || stop "That $2 has a character that does not belong in it. Copy it again."; }
endpoint="" region="" bucket="" key="" secret="" password=""
echo "Six answers from your password manager. The last two are not shown while you paste them." >&2
ask endpoint "1. Address of the backup store (https://...): " shown
ask region "2. Its region (Enter for auto): " shown auto
ask bucket "3. Name of the backup bucket: " shown
ask key "4. Key id: " shown
ask secret "5. Secret key: " hidden
ask password "6. Backup password: " hidden
plain "$endpoint" address; plain "$region" region; plain "$bucket" name; plain "$key" "key id"; plain "$secret" "secret key"
[[ "$endpoint" =~ ^https:// ]] || [ "$testing" = 1 ] || stop "The address must begin with https://"
begun="$(date +%s)"

# 3. The tools.
step="installing Docker"
need=()
command -v git >/dev/null 2>&1 || need+=(git)
command -v gpg >/dev/null 2>&1 || need+=(gnupg)
command -v curl >/dev/null 2>&1 || need+=(curl ca-certificates)
command -v openssl >/dev/null 2>&1 || need+=(openssl)
docker compose version >/dev/null 2>&1 || need+=(docker.io docker-compose-v2)
if [ "${#need[@]}" -gt 0 ]; then
  command -v apt-get >/dev/null 2>&1 || stop "Choose Ubuntu 24.04 for the server."
  export DEBIAN_FRONTEND=noninteractive
  # A new server is often still updating itself; wait for that, at most five minutes.
  for try in $(seq 1 30); do
    ! apt-get -qq update </dev/null >/dev/null 2>&1 || break
    [ "$try" -lt 30 ] || stop "The server's package lists could not be read."
    sleep 10
  done
  apt-get -qq -o DPkg::Lock::Timeout=300 install -y "${need[@]}" </dev/null >/dev/null
fi
docker info >/dev/null 2>&1 || stop "Docker is not running."
say "Tools ready."
work="$(mktemp -d)"
printf '%s' "$password" > "$work/password"; unset password

# 4. The newest backup.
step="downloading the backup"
printf '%s\n' RCLONE_LOG_LEVEL=ERROR RCLONE_CONFIG_OFFSITE_TYPE=s3 RCLONE_CONFIG_OFFSITE_PROVIDER=Other RCLONE_CONFIG_OFFSITE_NO_CHECK_BUCKET=true \
  "RCLONE_CONFIG_OFFSITE_ENDPOINT=$endpoint" "RCLONE_CONFIG_OFFSITE_REGION=$region" \
  "RCLONE_CONFIG_OFFSITE_ACCESS_KEY_ID=$key" "RCLONE_CONFIG_OFFSITE_SECRET_ACCESS_KEY=$secret" > "$work/rclone.env"
unset key secret
mkdir "$work/backup"
rclone() { docker run --rm --network "${MATLAO_PRACTICE_NETWORK:-bridge}" --env-file "$work/rclone.env" -v "$work/backup:/data" rclone/rclone:1.69 "$@" </dev/null; }
docker pull -q rclone/rclone:1.69 >/dev/null
folder="offsite:$bucket/${MATLAO_PRACTICE_PREFIX:-matlao-production}"
rclone lsf --files-only "$folder" > "$work/list" || stop "The backup bucket could not be read. Check answers 1 to 5."
name="$(grep -E '^matlao-[0-9]{8}T[0-9]{6}Z\.dump\.gpg$' "$work/list" | LC_ALL=C sort | tail -1 || true)"
[ -n "$name" ] || stop "There is no backup in that bucket."
grep -qxF "$name.sha256" "$work/list" || stop "The newest backup has no checksum beside it, so it may not be complete."
rclone copyto "$folder/$name" "/data/$name"; rclone copyto "$folder/$name.sha256" "/data/$name.sha256"
rm -f -- "$work/rclone.env"
stamp="${name#matlao-}"; stamp="${stamp%.dump.gpg}"
made="$(date -u -d "${stamp:0:4}-${stamp:4:2}-${stamp:6:2} ${stamp:9:2}:${stamp:11:2}:${stamp:13:2}" +%s)"
age="$(( ($(date +%s) - made) / 3600 ))"
say "Newest backup downloaded: $name, $age hours old."

# 5. The release matlao.com runs.
step="downloading the release"
if [ -n "${MATLAO_PRACTICE_RELEASE_DIR:-}" ]; then
  release="${release:-$(printf '%040d' 0)}"; mkdir "$work/release"
  cp -R "$MATLAO_PRACTICE_RELEASE_DIR/ops" "$MATLAO_PRACTICE_RELEASE_DIR/scripts" "$work/release/"
else
  [ -n "$release" ] || release="$(curl -fsS --max-time 20 "$site/api/health/ready" | grep -oE '"revision":"[0-9a-f]{40}"' | cut -d'"' -f4 || true)"
  [ -n "$release" ] || stop "matlao.com does not say which release it runs. Give it with --release <commit>."
  git init -q "$work/release"
  git -C "$work/release" fetch -q --depth 1 "$repository" "$release" </dev/null
  git -C "$work/release" checkout -q FETCH_HEAD
fi
api_image="${MATLAO_PRACTICE_API_IMAGE:-$images/matlao-api:$release}"; web_image="${MATLAO_PRACTICE_WEB_IMAGE:-$images/matlao-web:$release}"
for image in "$api_image" "$web_image"; do docker image inspect "$image" >/dev/null 2>&1 || docker pull -q "$image" >/dev/null; done
say "Release ${release:0:7} downloaded."

# 6. Settings made up on the spot: new database passwords, no service and no key of any.
step="preparing the practice copy"
secret() { openssl rand -hex 24; }
admin="$(secret)"; migrator="$(secret)"; runtime="$(secret)"
cat > "$work/env" <<ENV
APP_REVISION=$release
MATLAO_API_IMAGE=$api_image
MATLAO_WEB_IMAGE=$web_image
POSTGRES_PASSWORD=$admin
MATLAO_MIGRATOR_PASSWORD=$migrator
MATLAO_RUNTIME_PASSWORD=$runtime
DATABASE_URL=postgresql://matlao_runtime:$runtime@postgres:5432/matlao
MIGRATION_DATABASE_URL=postgresql://matlao_migrator:$migrator@postgres:5432/matlao
APP_ORIGIN=https://practice.invalid
ACCESSLOBBY_ISSUER=https://sign-in.invalid
ACCESSLOBBY_API_URL=https://sign-in.invalid
ACCESSLOBBY_CLIENT_ID=practice
ACCESSLOBBY_CLIENT_SECRET=$(secret)
AUTH_ENCRYPTION_KEY=$(openssl rand -base64 32)
MATLAO_SETTINGS_ENCRYPTION_KEY=$(openssl rand -base64 32)
MATLAO_PROXY_NETWORK=$proxy
ENV
# Both networks are closed: the restored database knows who hears alerts, and must not tell them.
cat > "$work/release/ops/compose.practice.yml" <<YML
networks:
  internal:
    internal: true
  dokploy-network:
    name: $proxy
    external: true
YML
chmod -R a+rX "$work/release"; chmod 711 "$work"
mine=1
docker network create --internal "$proxy" >/dev/null
docker compose -p "$project" --env-file "$work/env" -f "$work/release/ops/compose.yml" -f "$work/release/ops/compose.practice.yml" config --format json </dev/null > "$work/config"
[ "$(grep -c '"internal": true' "$work/config")" = 1 ] || stop "The practice copy would not be closed off, so it was not started."

# 7. The recovery itself.
step="recovering"
MATLAO_BACKUP_PASSPHRASE_FILE="$work/password" bash "$work/release/scripts/recover.sh" --env-file "$work/env" --project "$project" \
  --override ops/compose.practice.yml --skip-removals "$work/backup/$name" 2>&1 | tee "$work/log"
counts="$(sed -n 's/^RECOVERY DONE project=[^ ]* //p' "$work/log" | sed 's/seconds=/recover_seconds=/')"
[ -n "$counts" ] || stop "recover.sh did not finish."
say "The site is back."

step="looking at the recovered site"
one() { docker ps -q --filter "label=com.docker.compose.project=$project" --filter "label=com.docker.compose.service=$1" | sed -n 1p; }
docker exec "$(one web)" node -e "fetch('http://127.0.0.1:3000/').then(async r=>process.exit(r.status===200&&(await r.text()).includes('Matlao')?0:1)).catch(()=>process.exit(1))" || stop "The home page does not open."
docker exec "$(one api)" node -e "fetch('https://ntfy.sh/',{signal:AbortSignal.timeout(5000)}).then(()=>process.exit(1)).catch(()=>process.exit(0))" || stop "The practice copy can reach the internet, which it must not."
[ -z "$(one worker)" ] || stop "The worker runs, which it must not."
newest="$(docker exec -i "$(one postgres)" sh -c 'exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At' <<'SQL'
SELECT coalesce(to_char(max(created_at) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI"Z"'),'none') FROM accounts;
SQL
)"
step="wiping the practice copy"
wipe || { echo "The recovery worked, but the practice copy could not be wiped." >&2; exit 1; }
mine=0
printf 'RECOVERY PRACTICE PASS backup=%s age_hours=%s release=%s %s newest_member=%s seconds=%s\n' "$name" "$age" "${release:0:7}" "$counts" "$newest" "$(( $(date +%s) - begun ))"
echo "The practice copy is wiped. Send the line above, then delete the server you rented for this practice at the provider: it costs money until it is deleted."
