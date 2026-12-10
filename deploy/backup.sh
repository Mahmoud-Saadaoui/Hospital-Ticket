#!/usr/bin/env bash
# Backup (T50): mongodump of DATABASE_URI to a timestamped gzip archive.
#
#   deploy/backup.sh
#
# Writes BACKUP_DIR/backup-YYYYMMDDTHHMMSSZ.archive.gz (plus a .sha256 file),
# refuses an empty archive, keeps the newest BACKUP_KEEP archives (default 30),
# and prints the archive path on stdout (logs go to stderr).
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
load_ops_env

[ -n "${DATABASE_URI:-}" ] || die "DATABASE_URI is required (environment or ops.env)"
BACKUP_DIR="${BACKUP_DIR:-$REPO_DIR/backups}"
BACKUP_KEEP="${BACKUP_KEEP:-30}"
[[ "$BACKUP_KEEP" =~ ^[1-9][0-9]*$ ]] || die "BACKUP_KEEP must be a positive integer"
require_cmd mongodump

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
umask 077

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
archive="$BACKUP_DIR/backup-$stamp.archive.gz"
partial="$archive.partial"
config="$(mongo_uri_config "$DATABASE_URI")"
trap 'rm -f "$config" "$partial"' EXIT

log "backup started: $archive"
if ! mongodump --config="$config" --archive="$partial" --gzip --quiet; then
  die "mongodump failed; no backup written"
fi

size="$(file_size "$partial")"
[ "${size:-0}" -gt 0 ] || die "backup archive is empty; no backup written"
mv "$partial" "$archive"
( cd "$BACKUP_DIR" && sha256sum "$(basename "$archive")" > "$(basename "$archive").sha256" )
log "backup done: $size bytes"

# Retention: keep the newest BACKUP_KEEP archives.
mapfile -t old < <(ls -1 "$BACKUP_DIR"/backup-*.archive.gz 2>/dev/null | sort -r | tail -n +"$((BACKUP_KEEP + 1))")
for file in "${old[@]}"; do
  rm -f "$file" "$file.sha256"
  log "pruned old backup: $(basename "$file")"
done

printf '%s\n' "$archive"
