#!/usr/bin/env bash
# Rehearses matlao.com's three servers on one machine (M-217): three pretend servers, each with a
# Docker of its own, run the real compose files behind a stand-in for the load balancer, with a
# pretend store for the archive. A visitor and a saver knock all the time. Made-up data only.
#
#   rehearse.sh up <api image> <web image> <postgres image> <etcd image>
#   rehearse.sh lose-main | cut-main | wipe | handover | back | release | status | down
#
# The folder must not be under /tmp: Docker inside Docker hides that.
# It needs docker, about 8 GB of memory and 15 GB of disk. `down` removes only its own mxr* things.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"; dir="${REHEARSAL_DIR:-/var/tmp/mxr}"; net=mxr sub=10.78.9
mkdir -p "$dir"
E() { local n=$1; shift; docker exec -i "mxr$n" "$@"; }
cluster() { local n=$1; shift; DOCKER_HOST="tcp://$sub.1$n:2375" MATLAO_DEPLOY_CONF="$dir/node$n/deploy.conf" bash "$root/scripts/cluster.sh" "$@"; }
compose() { local n=$1; shift; DOCKER_HOST="tcp://$sub.1$n:2375" docker compose -p matlao-prod --env-file "$dir/node$n/production.env" -f "$root/ops/compose.yml" -f "$root/ops/compose.cluster.yml" "$@"; }
members() { for n in 1 2 3; do timeout 8 docker exec "mxr$n" docker exec matlao-prod-postgres-1 patronictl -c /tmp/patroni.yml list -f json 2>/dev/null && return; done; echo '[]'; }
main() { members | python3 -c 'import json,sys; print(next((m["Member"][4:] for m in json.load(sys.stdin) if m["Role"]=="Leader"),0))'; }
whole() {
  local from=$SECONDS
  until members | python3 -c '
import json,sys
m=json.load(sys.stdin); sys.exit(not(len(m)==3 and sum(x["State"]=="streaming" for x in m)==2 and any(x["Role"] in("Sync Standby","Quorum Standby") for x in m)))' 2>/dev/null; do
    [ $((SECONDS-from)) -lt ${WHOLE_WITHIN:-240} ] || { echo 'NOT whole'; members; exit 1; }; sleep 1
  done; echo "whole after $((SECONDS-from)) s"
}
sql() { E "$1" docker exec -i matlao-prod-postgres-1 psql -U matlao_admin -d "${3:-matlao}" -qAtX -v ON_ERROR_STOP=1 -c "$2"; }
worker_on() { for n in 1 2 3; do timeout 5 docker exec "mxr$n" docker logs --tail 200 matlao-prod-worker-1 2>/dev/null | grep -o '"event":"turn_[a-z]*"' | tail -1 | grep -q started && printf 'node%s ' "$n"; done; echo; }
# How long nobody could read or save since the mark, and whether every confirmed save is still there.
result() {
  docker exec mxr-saver cat /tmp/saves.jsonl > "$dir/saves.jsonl"; docker exec mxr-visitor cat /tmp/reads.jsonl > "$dir/reads.jsonl"
  python3 - "$dir" "$(cat "$dir/mark")" <<'PY'
import json,sys
for name in('reads','saves'):
    rows=sorted((r for r in map(json.loads,open(f'{sys.argv[1]}/{name}.jsonl')) if r['t']>=int(sys.argv[2])),key=lambda r:r['t'])
    longest=0;start=None
    for r in rows:
        if r['ok']: start=None
        else:
            start=start or r['t']; longest=max(longest,(r['t']-start)/1000+.25)
    print(f"  {name}: {len(rows)} tries, {sum(not r['ok'] for r in rows)} failed, longest without one {longest:.1f} s")
PY
  python3 -c 'import json,sys; print("\n".join(str(r["id"]) for r in map(json.loads,open(sys.argv[1])) if r["ok"]))' "$dir/saves.jsonl" > "$dir/ids"
  for n in 1 2 3; do
    have="$(sql "$n" 'SELECT id FROM rehearsal_saves' | sort | comm -12 - <(sort "$dir/ids") | wc -l)"
    echo "  node$n holds $have of $(wc -l < "$dir/ids") confirmed saves"
    [ "$have" -ge "$(wc -l < "$dir/ids")" ] || { echo 'LOST SAVES'; exit 1; }
  done
  echo "  main database: node$(main); worker: $(worker_on)"
}
mark() { date +%s%3N > "$dir/mark"; }
probes() {
  # Saves through the servers' own way to the main database, from a place that is not one of them.
  docker run -d --name mxr-saver --network "$net" --entrypoint node -v "$root/ops/cluster:/ops:ro" -w /app/apps/api "$1" /ops/rehearse-probe.mjs save "$2" "$sub.11,$sub.12,$sub.13" >/dev/null
  docker run -d --name mxr-visitor --network "$net" --entrypoint node -v "$dir/origin.pem:/origin.pem:ro" -e NODE_EXTRA_CA_CERTS=/origin.pem -v "$root/ops/cluster:/ops:ro" -w /app/apps/api "$1" /ops/rehearse-probe.mjs read "$sub.10" >/dev/null
}
case "${1:-}" in
up)
  api=$2 web=$3 pg=$4 etcd=$5
  docker network create --subnet "$sub.0/24" "$net" >/dev/null
  rnd() { openssl rand -hex 32; }
  mig=$(rnd) run=$(rnd)
  cat > "$dir/shared.env" <<X
NODE1_IP=$sub.11
NODE2_IP=$sub.12
NODE3_IP=$sub.13
PRIVATE_NET=$sub.0/24
CLUSTER_PASSWORD=$(rnd)
POSTGRES_PASSWORD=$(rnd)
MATLAO_MIGRATOR_PASSWORD=$mig
MATLAO_RUNTIME_PASSWORD=$run
DATABASE_URL=postgresql://matlao_runtime:$run@database:5432/matlao?sslmode=no-verify
MIGRATION_DATABASE_URL=postgresql://matlao_migrator:$mig@database:5432/matlao?sslmode=no-verify
DATABASE_POOL_MAX=15
MATLAO_API_IMAGE=$api
MATLAO_WEB_IMAGE=$web
MATLAO_CLUSTER_POSTGRES_IMAGE=$pg
ETCD_IMAGE=$etcd
HAPROXY_IMAGE=haproxy:3.2-alpine
CADDY_IMAGE=caddy:2-alpine
APP_ORIGIN=https://matlao.com
APP_REVISION=$(printf '1%.0s' $(seq 40))
AUTH_ENCRYPTION_KEY=$(openssl rand -base64 32)
MATLAO_SETTINGS_ENCRYPTION_KEY=$(openssl rand -base64 32)
PROMOTION_TOKEN_SECRET=$(rnd)
ACCESSLOBBY_ISSUER=https://signin.invalid
ACCESSLOBBY_API_URL=https://signin.invalid
ACCESSLOBBY_CLIENT_ID=rehearsal
CLOUDFLARE_NETS=$sub.0/24
ARCHIVE_S3_PREFIX=mxr/matlao
ARCHIVE_S3_ENDPOINT=http://$sub.20:9090
ARCHIVE_S3_REGION=us-east-1
ARCHIVE_S3_KEY_ID=rehearsal
ARCHIVE_S3_SECRET=rehearsal
ARCHIVE_ENCRYPTION_KEY=$(rnd)
ARCHIVE_CHECK_SECONDS=20
X
  docker run -d --name mxr-store --network "$net" --ip "$sub.20" -e COM_ADOBE_TESTING_S3MOCK_STORE_INITIAL_BUCKETS=mxr adobe/s3mock >/dev/null
  docker save "$api" "$web" "$pg" "$etcd" haproxy:3.2-alpine caddy:2-alpine -o "$dir/images.tar"
  # One certificate for all three, as on the real servers.
  openssl req -new -x509 -days 30 -nodes -subj /CN=matlao.com -addext subjectAltName=DNS:matlao.com -keyout "$dir/origin.key" -out "$dir/origin.pem" 2>/dev/null
  for n in 1 2 3; do (
    mkdir -p "$dir/node$n/cluster/tls" "$dir/node$n/cluster/state"
    { echo "NODE_NAME=node$n"; echo "NODE_IP=$sub.1$n"; echo "MATLAO_CLUSTER_DIR=$dir/node$n/cluster"; cat "$dir/shared.env"; } > "$dir/node$n/production.env"
    printf 'MATLAO_ENVIRONMENT=production\nMATLAO_ENV_FILE=%s\nMATLAO_SRC=%s\nMATLAO_BUILD_ROOT=%s\nMATLAO_COMPOSE_OVERRIDE=ops/compose.cluster.yml\nMATLAO_DRAIN_SECONDS=12\n' "$dir/node$n/production.env" "$root" "$dir/build" > "$dir/node$n/deploy.conf"
    cp "$dir/origin.pem" "$dir/origin.key" "$dir/node$n/cluster/tls/"
    # `--tls=false`: a door for this rehearsal only, on the pretend network.
    docker run -d --privileged --name "mxr$n" --hostname "node$n" --network "$net" --ip "$sub.1$n" -e DOCKER_TLS_CERTDIR= -v "$root:$root:ro" -v "$dir:$dir" docker:28-dind dockerd --host=unix:///var/run/docker.sock --host=tcp://0.0.0.0:2375 --tls=false >/dev/null
    until E "$n" docker info >/dev/null 2>&1; do sleep 1; done
    E "$n" docker load -q -i "$dir/images.tar" >/dev/null
  ) & done; wait
  mkdir -p "$dir/build"; ln -sfn "$root" "$dir/build/src-1111111"
  rm -f "$dir/images.tar"
  { printf 'defaults\n mode tcp\n timeout connect 3s\n timeout client 60s\n timeout server 60s\nlisten https\n bind :443\n balance roundrobin\n option httpchk GET /\n'
    for n in 1 2 3; do echo " server s$n $sub.1$n:8443 send-proxy-v2 check port 8081 inter 3s fall 2 rise 2 on-marked-down shutdown-sessions"; done; } > "$dir/lb.cfg"
  docker run -d --name mxr-lb --network "$net" --ip "$sub.10" -u root -v "$dir/lb.cfg:/usr/local/etc/haproxy/haproxy.cfg:ro" haproxy:3.2-alpine >/dev/null
  for n in 1 2 3; do cluster "$n" up --yes-production >"$dir/up$n.log" 2>&1 & done; wait
  whole
  for n in 1 2 3; do compose "$n" up -d >"$dir/app$n.log" 2>&1 || tail -5 "$dir/app$n.log"; done
  sql "$(main)" 'CREATE TABLE rehearsal_saves(id bigserial PRIMARY KEY, at timestamptz DEFAULT now()); ALTER TABLE rehearsal_saves OWNER TO matlao_migrator; GRANT INSERT,SELECT ON rehearsal_saves TO matlao_runtime; GRANT USAGE ON SEQUENCE rehearsal_saves_id_seq TO matlao_runtime'
  probes "$api" "$run"; mark; sleep 15; cluster 1 status; result ;;
lose-main)
  m=$(main); mark; echo "== node$m loses its power; it had the main database"
  docker kill "mxr$m" >/dev/null; sleep 60
  docker start "mxr$m" >/dev/null; echo '  it is back'; whole; sleep 15; result ;;
cut-main)
  m=$(main); mark; echo "== node$m, with the main database, is cut off from the network"
  docker network disconnect -f "$net" "mxr$m"; sleep 60
  echo "  the cut-off one says it is a copy: $(sql "$m" 'SELECT pg_is_in_recovery()' 2>&1 | tail -1)"
  docker network connect --ip "$sub.1$m" "$net" "mxr$m"; whole; sleep 15; result ;;
wipe)
  m=$(main); t=$(( m % 3 + 1 )); o=$(( t % 3 + 1 )); mark; echo "== node$t is lost for good and made again, empty"
  compose "$t" down -v >/dev/null 2>&1; sleep 25
  vote() { E "$o" docker exec matlao-prod-etcd-1 etcdctl "$@"; }
  vote member remove "$(vote member list | grep ", node$t," | cut -d, -f1)" >/dev/null
  vote member add "node$t" "--peer-urls=http://$sub.1$t:2380" >/dev/null
  ETCD_STATE=existing compose "$t" up -d >"$dir/wipe.log" 2>&1 || tail -3 "$dir/wipe.log"; whole; sleep 15; result ;;
back)
  echo '== everything is deleted by mistake, and the minute before is brought back'
  m=$(main); sleep 45; when="$(date -u '+%F %T UTC')"; sleep 3
  before=$(sql "$m" "SELECT count(*) FROM rehearsal_saves WHERE at < timestamptz '$when' - interval '1 second'")
  docker stop -t 1 mxr-saver >/dev/null; sql "$m" 'DELETE FROM rehearsal_saves'; from=$SECONDS
  E "$m" docker exec matlao-prod-postgres-1 bash /opt/matlao/archive.sh back "$when"
  name=$(sql "$m" "SELECT datname FROM pg_database WHERE datname LIKE 'matlao_at_%'" postgres)
  found=$(sql "$m" 'SELECT count(*) FROM rehearsal_saves' "$name")
  echo "  $name after $((SECONDS-from)) s: $found saves, $before were there at that minute; live has $(sql "$m" 'SELECT count(*) FROM rehearsal_saves')"
  [ "$found" -ge "$before" ] || { echo 'NOT ALL BACK'; exit 1; }
  sql "$m" "DROP DATABASE $name" postgres
  docker start mxr-saver >/dev/null; docker exec mxr-saver sh -c ': > /tmp/saves.jsonl' ;;
handover)
  m=$(main); mark; echo "== node$m hands the main database over on purpose"
  cluster "$m" handover --yes-production >/dev/null; whole; sleep 10; result ;;
release)
  mark; echo '== a release, one server after another'
  new="$(printf '2%.0s' $(seq 40))"; ln -sfn "$root" "$dir/build/src-2222222"
  cat > "$dir/deploy.sh" <<X
set -e
sed -i "s/^APP_REVISION=.*/APP_REVISION=$new/" "\$MATLAO_ENV_FILE"
c() { docker compose -p matlao-prod --env-file "\$MATLAO_ENV_FILE" -f "$root/ops/compose.yml" -f "$root/ops/compose.cluster.yml" "\$@" >/dev/null 2>&1; }
c up --no-deps --force-recreate --exit-code-from migrate migrate
c up -d --wait --no-deps api web
c up -d --no-deps worker
X
  for n in 1 2 3; do MATLAO_DEPLOY_COMMAND="$dir/deploy.sh" cluster "$n" release --sha "$new" --yes-production; sleep 8; done
  result ;;
status) cluster 1 status; echo "worker: $(worker_on)" ;;
down) docker rm -fv mxr1 mxr2 mxr3 mxr-lb mxr-store mxr-saver mxr-visitor >/dev/null 2>&1 || true; docker network rm "$net" >/dev/null 2>&1 || true; rm -rf "$dir" ;;
*) sed -n '6,9p' "$0"; exit 2 ;;
esac
