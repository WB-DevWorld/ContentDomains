#!/usr/bin/env bash
# Practises a full recovery on any computer with Docker (M-172), and writes down the time.
#
#   recovery-rehearsal.sh <api image> <web image> [accounts, default 5000]
#
# It starts Matlao with made-up data, takes an encrypted backup, DESTROYS everything it started,
# recovers from the backup with recover.sh, and checks that every table came back the same, row by
# row. Everything runs in a Compose project and network of its own with a random name, with
# passwords made on the spot: it never touches another project and needs no secrets.
# Ends with "RECOVERY REHEARSAL PASS ..." or "RECOVERY REHEARSAL FAIL ...".
#
# What it does not prove: that the real backup bucket, the real passphrase and a real server are
# at hand. That needs the owner's keys; INCIDENT_AND_RECOVERY.md has the steps.
set -euo pipefail
umask 077
api_image="${1:?Pass the API image}"; web_image="${2:?Pass the web image}"; accounts="${3:-5000}"
[[ "$accounts" =~ ^[0-9]{1,6}$ ]] || { echo "The number of accounts must be a number." >&2; exit 2; }
release="$(cd "$(dirname "$0")/.." && pwd)"
project="matlao-rehearsal-$(openssl rand -hex 4)"
work="$(mktemp -d)"; result=FAIL; detail="did not finish"
secret() { openssl rand -hex 24; }
clean() { compose down -v --timeout 5 </dev/null >/dev/null 2>&1 || true; }
finish() {
  clean; docker network rm "$project-proxy" >/dev/null 2>&1 || true; rm -rf -- "$work"
  printf 'RECOVERY REHEARSAL %s %s\n' "$result" "$detail"
}
trap finish EXIT

revision="$(git -C "$release" rev-parse HEAD 2>/dev/null || printf '%040d' 0)"
admin="$(secret)"; migrator="$(secret)"; runtime="$(secret)"
cat > "$work/env" <<ENV
APP_REVISION=$revision
MATLAO_API_IMAGE=$api_image
MATLAO_WEB_IMAGE=$web_image
POSTGRES_PASSWORD=$admin
MATLAO_MIGRATOR_PASSWORD=$migrator
MATLAO_RUNTIME_PASSWORD=$runtime
DATABASE_URL=postgresql://matlao_runtime:$runtime@postgres:5432/matlao
MIGRATION_DATABASE_URL=postgresql://matlao_migrator:$migrator@postgres:5432/matlao
APP_ORIGIN=https://rehearsal.invalid
ACCESSLOBBY_ISSUER=https://sign-in.invalid
ACCESSLOBBY_API_URL=https://sign-in.invalid
ACCESSLOBBY_CLIENT_ID=rehearsal
ACCESSLOBBY_CLIENT_SECRET=$(secret)
AUTH_ENCRYPTION_KEY=$(openssl rand -base64 32)
MATLAO_SETTINGS_ENCRYPTION_KEY=$(openssl rand -base64 32)
MATLAO_PROXY_NETWORK=$project-proxy
ENV
# compose.yml names the proxy network itself; a small extra file gives the rehearsal its own.
mkdir -p "$work/release"; cp -R "$release/ops" "$release/scripts" "$work/release/"
printf 'networks:\n  dokploy-network:\n    name: %s\n    external: true\n' "$project-proxy" > "$work/release/ops/compose.rehearsal.yml"
chmod -R a+rX "$work/release"; chmod 711 "$work"
release="$work/release"
compose() { docker compose -p "$project" --env-file "$work/env" -f "$release/ops/compose.yml" -f "$release/ops/compose.rehearsal.yml" "$@"; }
docker network create "$project-proxy" >/dev/null
psql_admin() { docker exec -i "$(compose ps -q postgres)" sh -c 'exec psql -v ON_ERROR_STOP=1 -q -At -U "$POSTGRES_USER" -d "$POSTGRES_DB" "$@"' sh "$@"; }
# One line for every table: its name, its number of rows and a fingerprint of all of them. The two
# alert tables are left out: the running site writes in them every minute.
fingerprint() {
  psql_admin <<'SQL'
SELECT format('SELECT %L||'' ''||count(*)||'' ''||coalesce(md5(string_agg(h,'''' ORDER BY h)),''-'') FROM (SELECT md5(t::text) h FROM public.%I t) x;', tablename, tablename)
FROM pg_tables WHERE schemaname='public' AND tablename NOT IN ('ops_signals','ops_faults') ORDER BY tablename \gexec
SQL
}

echo "1. Starting a site with $accounts made-up members."
compose up -d --wait --wait-timeout 180 api web </dev/null 2>&1 | tail -1
psql_admin -v n="$accounts" <<'SQL'
INSERT INTO accounts(id,kind,display_name) SELECT gen_random_uuid(),'personal','Rehearsal '||i FROM generate_series(1,:n) i;
INSERT INTO collections(id,account_id,name) SELECT gen_random_uuid(),id,'Rehearsal' FROM accounts WHERE display_name LIKE 'Rehearsal %';
INSERT INTO places(id,name,country_code,source) VALUES(gen_random_uuid(),'Rehearsal place','GH','rehearsal');
INSERT INTO media_assets(id,account_id,kind,file_name,object_key,upload_key,content_type,byte_length,upload_expires_at)
  SELECT g,id,'audio','voice.wav','rehearsal/'||g,'rehearsal-upload/'||g,'audio/wav',1,now() FROM (SELECT id,gen_random_uuid() g FROM accounts WHERE display_name LIKE 'Rehearsal %') a;
INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,narration_asset_id,status)
  SELECT gen_random_uuid(),a.id,gen_random_uuid(),'rehearsal',c.id,(SELECT id FROM places WHERE source='rehearsal'),m.id,'draft'
  FROM accounts a JOIN collections c ON c.account_id=a.id AND c.name='Rehearsal' JOIN media_assets m ON m.account_id=a.id;
SQL
compose stop api web </dev/null >/dev/null 2>&1

echo "2. Taking an encrypted backup."
fingerprint > "$work/before"
printf '%s' "$(secret)" > "$work/passphrase"
( cd "$release" && MATLAO_COMPOSE_PROJECT="$project" MATLAO_COMPOSE_FILE=ops/compose.yml:ops/compose.rehearsal.yml MATLAO_ENV_FILE="$work/env" bash scripts/backup.sh "$work/backups" ) </dev/null >/dev/null
dump="$(ls -1t "$work"/backups/matlao-*.dump | sed -n 1p)"
gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$work/passphrase" --symmetric --cipher-algo AES256 --output "$dump.gpg" "$dump"
sha256sum "$dump.gpg" > "$dump.gpg.sha256"

echo "3. Losing the server: containers and data are gone."
clean; rm -f -- "$dump"; lost_at="$(date +%s)"
[ -z "$(docker ps -aq --filter "label=com.docker.compose.project=$project")$(docker volume ls -q --filter "label=com.docker.compose.project=$project")" ] || { detail="the old site is still there"; exit 1; }

echo "4. Recovering from the backup."
MATLAO_BACKUP_PASSPHRASE_FILE="$work/passphrase" bash "$release/scripts/recover.sh" --env-file "$work/env" --project "$project" \
  --override ops/compose.rehearsal.yml --skip-removals "$dump.gpg" || { detail="recover.sh stopped"; exit 1; }
seconds="$(( $(date +%s) - lost_at ))"

echo "5. Comparing every table."
fingerprint > "$work/after"
diff "$work/before" "$work/after" || { detail="the data differs"; exit 1; }
if MATLAO_BACKUP_PASSPHRASE_FILE="$work/passphrase" bash "$release/scripts/recover.sh" --env-file "$work/env" --project "$project" \
  --override ops/compose.rehearsal.yml --skip-removals "$dump.gpg" >/dev/null 2>&1; then detail="recover.sh ran over a site that was there"; exit 1; fi
result=PASS; detail="seconds=$seconds tables=$(wc -l < "$work/after") accounts=$accounts backup_bytes=$(stat -c %s "$dump.gpg")"
