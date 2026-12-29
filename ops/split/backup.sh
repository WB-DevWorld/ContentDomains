#!/usr/bin/env bash
# The database backup on the workers server (M-217). Dokploy's schedule runs it there from the folder
# into which it fetched this repository, and shows its output:
#
#   bash /etc/dokploy/compose/<name of the workers part>/code/ops/split/backup.sh [--no-restore-check]
#
# Settings come from what is typed in Dokploy for that part. The database is on another server and is
# read over the private network, encrypted, so this server needs no key to sign in there.
set -euo pipefail
umask 077
code="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
keep="${MATLAO_BACKUP_HOME:-/opt/matlao-prod}"
[ -r "$code/ops/.env" ] || { echo "No settings in $code/ops: deploy the workers part first." >&2; exit 1; }
mkdir -p "$keep/backups" "$keep/state"
# A release fetches the folder anew. A copy keeps a running backup whole.
work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT
cp "$code/ops/.env" "$work/env"
revision="$(sed -n 's/^APP_REVISION=//p' "$work/env" | tail -1 | tr -d '"')"
mkdir -p "$work/src-${revision:0:7}"
cp -r "$code/scripts" "$code/ops" "$work/src-${revision:0:7}/"
cat > "$work/conf" <<CONF
MATLAO_ENVIRONMENT=production
MATLAO_ENV_FILE=$work/env
MATLAO_BUILD_ROOT=$work
MATLAO_BACKUP_DIR=$keep/backups
MATLAO_STATE_DIR=$keep/state
MATLAO_BACKUP_OFFSITE=s3
MATLAO_DATABASE_REMOTE=1
MATLAO_BACKUP_EXPECT_MINUTES=150
MATLAO_BACKUP_HOURLY_DAYS=2
MATLAO_BACKUP_KEEP_DAYS=14
CONF
[ ! -r /etc/matlao/backup.conf ] || cat /etc/matlao/backup.conf >> "$work/conf"
MATLAO_DEPLOY_CONF="$work/conf" bash "$work/src-${revision:0:7}/scripts/backup-nightly.sh" "$@"
