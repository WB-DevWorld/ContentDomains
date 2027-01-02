#!/usr/bin/env bash
# Which old versions of Matlao lie on this server and could go (M-242). IT ONLY LISTS. It has no way to
# remove anything, and nothing starts it by itself. For matlao.com's own servers only, from the folder
# into which Dokploy fetched this repository:
#
#   bash /etc/dokploy/compose/<name of the app or workers part>/code/ops/split/old-images.sh
#
# It keeps the running version, the two built before it, everything built after it (a version that was
# taken back or is about to go live), every image that any container uses, also a stopped one, and every
# image it is not sure about. It looks at no volume, no build cache and nobody else's images.
set -euo pipefail
keep_before=2
from=ghcr.io/wb-devworld
code="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
part="$(sed -n 's/^COMPOSE_PROFILES=//p' "$code/ops/.env" 2>/dev/null | tail -1 | tr -d '"' || true)"
case "$part" in app|workers) ;; *) echo 'This is not the app or workers part of matlao.com on its own servers: nothing is listed.' >&2; exit 2;; esac
[ $# -eq 0 ] || { echo 'This script takes no options: it can only list.' >&2; exit 2; }

containers="$(docker ps -aq --no-trunc)"
# One line for each container: whether it runs, its image's identity, and the name it was started with.
uses=""
# shellcheck disable=SC2086
[ -z "$containers" ] || uses="$(docker inspect --format '{{.State.Running}} {{.Image}} {{.Config.Image}}' $containers)"
all="$(docker image ls --no-trunc --digests --format '{{.ID}} {{.Repository}} {{.Digest}}')"

echo "OLD VERSIONS on this server ($part). This is a list only: nothing was removed."
for component in api web; do
  name="$from/matlao-$component"
  rows=""; running=""
  while read -r id; do
    [ -n "$id" ] || continue
    # An image somebody gave another name as well is not only ours.
    shared=no; [ -z "$(awk -v i="$id" -v n="$name" '$1==i && $2!=n' <<<"$all")" ] || shared=yes
    used=no; runs=no
    while read -r alive image started; do
      match=no
      [ "$image" = "$id" ] && match=yes
      while read -r digest; do case "$started" in "$name"*"@$digest") match=yes;; esac; done < <(awk -v i="$id" '$1==i && $3 ~ /^sha256:/ {print $3}' <<<"$all")
      [ "$match" = yes ] || continue
      used=yes; [ "$alive" = true ] && runs=yes
    done <<<"$uses"
    about="$(docker image inspect --format '{{.Created}} {{.Size}}' "$id")"
    built="$(date -ud "${about% *}" +%s)"
    rows+="$built $id ${about##* } $used $shared"$'\n'
    # With two running versions, in the middle of a release, count back from the older one.
    if [ "$runs" = yes ] && { [ -z "$running" ] || [ "$built" -lt "$running" ]; }; then running="$built"; fi
  done < <(awk -v n="$name" '$2==n {print $1}' <<<"$all" | sort -u)
  [ -n "$rows" ] || { echo "$component: no version here."; continue; }
  if [ -z "$running" ]; then echo "$component: $(grep -c . <<<"$rows") here, but none runs, so it is not clear which to keep. All stay."; continue; fi
  # Newest first. Only what is older than the running one counts as "before it".
  # Versions with the same time are the same build of this part published twice, so they count once.
  before=0; last=""; old=0; bytes=0; lines=""
  while read -r built id size used shared; do
    [ -n "$built" ] && [ "$built" -lt "$running" ] || continue
    [ "$built" = "$last" ] || { before=$((before + 1)); last="$built"; }
    [ "$before" -gt "$keep_before" ] && [ "$used" = no ] && [ "$shared" = no ] || continue
    old=$((old + 1)); bytes=$((bytes + size))
    lines+="  built $(date -ud "@$built" '+%F %H:%M') UTC  $((size / 1000000)) MB  $id"$'\n'
  done < <(sort -k1,1nr -k2,2 <<<"$rows")
  echo "$component: $(grep -c . <<<"$rows") here, $old could go, at most $((bytes / 1000000)) MB together (shared parts are counted each time)."
  printf '%s' "$lines"
done
echo 'Before anybody removes one: a version that never went live counts as one of the two kept. Compare with the'
echo "deployments in Dokploy, and get the owner's yes. Each version also stays available at GitHub."
