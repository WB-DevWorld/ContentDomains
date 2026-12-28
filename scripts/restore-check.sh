#!/usr/bin/env bash
set -euo pipefail
# Restore ONLY into a disposable PostgreSQL container, never into the application database.
# Run on the host after copying a backup back from its off-host destination.
#
#   restore-check.sh <dump>                      a custom-format pg_dump file
#   restore-check.sh <dump>.gpg                  an encrypted copy; needs
#                                                MATLAO_BACKUP_PASSPHRASE_FILE (root-only file)
# Optional: POSTGRES_IMAGE (use the pinned production image), MATLAO_RESTORE_CHECK_MEMORY
# (memory cap of the disposable container, default 1g: the production server is shared and
# has little spare memory). Ends with one line "RESTORE DRILL PASS ..." or "RESTORE DRILL FAIL
# ..." and exits non-zero on failure. Prints counts only, never row contents.
task_input="${1:?Pass a custom-format PostgreSQL dump file (or its .gpg copy)}"
task_started="$(date +%s)"
task_result=FAIL
task_reason="did not finish"
task_container="matlao-restore-check-$(date -u +%Y%m%d%H%M%S)-$$"
task_image="${POSTGRES_IMAGE:-postgres:17-bookworm}"
task_tmp=""
task_finish() {
  docker rm -fv "$task_container" >/dev/null 2>&1 || true
  [ -z "$task_tmp" ] || rm -rf -- "$task_tmp"
  printf 'RESTORE DRILL %s file=%s seconds=%s %s\n' "$task_result" "$(basename "$task_input")" "$(( $(date +%s) - task_started ))" "$task_reason"
}
trap task_finish EXIT
fail() { task_reason="$1"; exit 1; }
# pg_restore repeats the row it stopped at, so only fixed words, the table and the line may pass: the
# output ends in a log, and the row is a member's. A row can hold line breaks and imitate a message,
# so never let free text through here.
restore_words() {
  local all said; all="$(cat)"; [ -n "$all" ] || return 0
  said="$(grep -oE '^pg_restore: error: (COPY failed for table "[A-Za-z0-9_]+"|could not (execute query|read from input file|open input file)|input file does not appear to be a valid archive|input file is too short|unsupported version)|^CONTEXT: +COPY [A-Za-z0-9_]+, line [0-9]+' <<< "$all" || true)"
  printf '%s\n' "${said:-The restore said something that is kept back here, because it can hold details of a member.}" >&2
}

test -s "$task_input" || fail "input is missing or empty"
task_dump="$task_input"
if [[ "$task_input" == *.gpg ]]; then
  task_passphrase="${MATLAO_BACKUP_PASSPHRASE_FILE:-}"
  [ -n "$task_passphrase" ] && [ -r "$task_passphrase" ] || fail "MATLAO_BACKUP_PASSPHRASE_FILE is not readable"
  task_tmp="$(mktemp -d)"; chmod 700 "$task_tmp"
  task_dump="$task_tmp/restore.dump"
  ( umask 077; gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$task_passphrase" \
      --decrypt --output "$task_dump" "$task_input" ) || fail "decryption failed (wrong passphrase or damaged file)"
  test -s "$task_dump" || fail "decrypted dump is empty"
fi

task_password="$(openssl rand -hex 24)"
docker run --rm -d --name "$task_container" --network none \
  --memory "${MATLAO_RESTORE_CHECK_MEMORY:-1g}" --cpus "${MATLAO_RESTORE_CHECK_CPUS:-1}" \
  -e POSTGRES_PASSWORD="$task_password" -e POSTGRES_DB=restore_check "$task_image" >/dev/null || fail "could not start the disposable database"
task_ready=0
for _ in {1..60}; do
  if docker exec "$task_container" pg_isready -U postgres -d restore_check >/dev/null 2>&1; then task_ready=1; break; fi
  sleep 1
done
[ "$task_ready" = 1 ] || fail "disposable database did not start"
# pg_isready can answer during the image's first-start restart; wait for a real query.
for _ in {1..30}; do docker exec "$task_container" psql -U postgres -d restore_check -Atc 'SELECT 1' >/dev/null 2>&1 && break; sleep 1; done
docker exec -i -e PGOPTIONS='-c log_min_messages=fatal' "$task_container" pg_restore --exit-on-error --no-owner --no-acl -U postgres -d restore_check < "$task_dump" 2>&1 >/dev/null | restore_words || fail "pg_restore failed"
task_counts="$(docker exec "$task_container" psql -v ON_ERROR_STOP=1 -U postgres -d restore_check -At -F ' ' -c \
  "SELECT 'migrations='||(SELECT count(*) FROM schema_migrations)||' accounts='||(SELECT count(*) FROM accounts)||' posts='||(SELECT count(*) FROM posts)")" || fail "count queries failed"
[[ "$task_counts" =~ migrations=([0-9]+) ]] && [ "${BASH_REMATCH[1]}" -gt 0 ] || fail "no applied migrations in the restored copy"
task_result=PASS
task_reason="$task_counts"
printf 'Restore succeeded in a disposable container. Verify an authorized sample separately.\n'
