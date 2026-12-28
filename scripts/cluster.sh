#!/usr/bin/env bash
# matlao.com on three servers (M-217, docs/PRODUCTION-CLUSTER.md). Runs on one of them and changes
# only that one. Settings: $MATLAO_DEPLOY_CONF, with MATLAO_COMPOSE_OVERRIDE=ops/compose.cluster.yml.
#
#   cluster.sh status                     the three servers, the main database, the copies
#   cluster.sh is-main                    ends well only where the main database is (for timers)
#   cluster.sh fingerprint                one line that must be the same on all three servers
#   cluster.sh up --yes-production        start or update the vote, database, web door and health
#   cluster.sh drain|undrain --yes-production   take this server out of the load balancer, or back
#   cluster.sh handover --yes-production  move the main database to another server, about 5 seconds
#   cluster.sh release <deploy-production.sh options>   release here while the other two serve
#       --even-alone                      only in an emergency: when the other two are not well
set -euo pipefail
conf="${MATLAO_DEPLOY_CONF:-/etc/matlao/deploy-production.conf}"
die() { printf 'REFUSED: %s\n' "$*" >&2; exit 2; }
log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }
[ -r "$conf" ] || die "missing $conf"
set -a
# shellcheck disable=SC1090
. "$conf"
set +a
: "${MATLAO_ENV_FILE:?}" "${MATLAO_SRC:?}" "${MATLAO_BUILD_ROOT:?}"
[ "${MATLAO_COMPOSE_OVERRIDE:-}" = ops/compose.cluster.yml ] || die "MATLAO_COMPOSE_OVERRIDE must be ops/compose.cluster.yml in $conf"
envval() { sed -n "s/^$1=//p" "$MATLAO_ENV_FILE" | tail -1 | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/"; }
me="$(envval NODE_NAME)"; ip="$(envval NODE_IP)"
[[ "$me" =~ ^node[1-3]$ ]] && [ -n "$ip" ] || die "NODE_NAME and NODE_IP are not set in the environment file"
state="$(envval MATLAO_CLUSTER_DIR)"; state="${state:-/etc/matlao/cluster}/state"
current="$(envval APP_REVISION)"; src="$MATLAO_BUILD_ROOT/src-${current:0:7}"
[[ "$current" =~ ^[0-9a-f]{40}$ ]] && [ -d "$src" ] || src="$MATLAO_SRC"
compose() {
  # Before the first release there is no application image yet, and Compose wants a name.
  local image; image="$(envval MATLAO_API_IMAGE)"
  if [ -z "$image" ]; then export MATLAO_API_IMAGE=none MATLAO_WEB_IMAGE=none; fi
  docker compose -p matlao-prod --env-file "$MATLAO_ENV_FILE" -f "$src/ops/compose.yml" -f "$src/ops/compose.cluster.yml" "$@"
}
patroni() { compose exec -T postgres patronictl -c /tmp/patroni.yml "$@" </dev/null; }
is_main() { [ "$(compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d postgres -qAtXc "SELECT pg_is_in_recovery()"' </dev/null 2>/dev/null)" = f ]; }
health() { curl -s -m 5 "http://$1:8081/" || true; }
# One main database and two copies that follow it, one of which confirms each save.
database_whole() {
  patroni list -f json 2>/dev/null | python3 -c '
import json,sys
m=json.load(sys.stdin)
sys.exit(not(len(m)==3 and sum(x["Role"]=="Leader" for x in m)==1 and sum(x["State"]=="streaming" for x in m)==2 and any(x["Role"] in("Sync Standby","Quorum Standby") for x in m)))' 2>/dev/null
}
others_well() {
  local n other
  for n in 1 2 3; do
    other="$(envval "NODE${n}_IP")"
    [ "$other" = "$ip" ] || curl -fsS -m 5 -o /dev/null "http://$other:8081/" 2>/dev/null || { echo "node$n: $(health "$other")" >&2; return 1; }
  done
  database_whole || { echo 'the database is not whole' >&2; return 1; }
}
command="${1:-}"; [ $# -eq 0 ] || shift
yes=0; alone=0; rest=()
for a in "$@"; do case "$a" in --yes-production) yes=1; rest+=("$a");; --even-alone) alone=1;; *) rest+=("$a");; esac; done
changes() { [ "$yes" = 1 ] || die "'$command' changes production; add --yes-production"; }
case "$command" in
status)
  for n in 1 2 3; do printf 'node%s  %s\n' "$n" "$(health "$(envval "NODE${n}_IP")" | grep . || echo 'no answer')"; done
  patroni list || true
  compose exec -T postgres bash /opt/matlao/archive.sh status </dev/null || true ;;
is-main) is_main ;;
fingerprint)
  # Every setting except this server's own name and address and the release. Shows no value.
  grep -E '^[A-Za-z_0-9]+=' "$MATLAO_ENV_FILE" | grep -vE '^(NODE_NAME|NODE_IP|ETCD_STATE)=' | LC_ALL=C sort | sha256sum | cut -c1-16 ;;
up)
  changes; mkdir -p "$state"
  compose up -d etcd postgres database </dev/null
  if [ "$src" != "$MATLAO_SRC" ]; then compose up -d --no-deps health caddy </dev/null; fi ;;
drain) changes; mkdir -p "$state"; touch "$state/drain"; log "$me gets no new visitors within 15 seconds." ;;
undrain) changes; rm -f "$state/drain"; log "$me may get visitors again." ;;
handover)
  changes; is_main || die "the main database is not on $me"
  database_whole || die "no copy is ready to take over"
  patroni switchover matlao --leader "$me" --force ;;
release)
  # The check of a release (--dry-run) and the first one need no visitors moved.
  deploy="${MATLAO_DEPLOY_COMMAND:-$MATLAO_SRC/scripts/deploy-production.sh}"
  if [ "$yes" = 0 ]; then exec bash "$deploy" "${rest[@]}"; fi
  if [[ " ${rest[*]} " == *" --first-install "* ]]; then exec bash "$deploy" "${rest[@]}"; fi
  if [ "$alone" = 0 ]; then others_well || die "the other servers must be well first (see above)"; fi
  mkdir -p "$state"; touch "$state/drain"
  trap 'rm -f "$state/drain"' EXIT
  log "$me: waiting until the load balancer sends no more visitors here."
  sleep "${MATLAO_DRAIN_SECONDS:-25}"
  bash "$deploy" "${rest[@]}"
  # The release has a folder of its own: let the web door, its health and the way to the database read
  # it too, now that nobody is here.
  current="$(envval APP_REVISION)"; src="$MATLAO_BUILD_ROOT/src-${current:0:7}"; [ -d "$src" ] || src="$MATLAO_SRC"
  compose up -d --no-deps --wait database health caddy </dev/null
  rm -f "$state/drain"; trap - EXIT
  for _ in $(seq 60); do curl -fsS -m 5 -o /dev/null "http://$ip:8081/" 2>/dev/null && { log "$me serves again. Go on with the next server."; exit 0; }; sleep 1; done
  die "$me does not say that it is well after the release: $(health "$ip")" ;;
*) sed -n '5,14p' "$0"; exit 2 ;;
esac
