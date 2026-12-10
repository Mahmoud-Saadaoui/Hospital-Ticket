#!/usr/bin/env bash
# Restore (T50): mongorestore of a backup archive into DATABASE_URI.
#
#   deploy/restore.sh <archive.gz> [--yes]
#
# DESTRUCTIVE: collections in the archive replace the ones in the target
# database (--drop). Without --yes the script asks for confirmation.
# The checksum is verified when a .sha256 file sits next to the archive.
# After a restore, run the migrations (`npm run migrate`) before starting the
# app if the backup comes from an older version.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
load_ops_env

archive="${1:-}"
confirm="${2:-}"
[ -n "$archive" ] || die "usage: deploy/restore.sh <archive.gz> [--yes]"
[ -f "$archive" ] || die "archive not found: $archive"
[ "$(file_size "$archive")" -gt 0 ] || die "archive is empty: $archive"
[ -n "${DATABASE_URI:-}" ] || die "DATABASE_URI is required (environment or ops.env)"
require_cmd mongorestore

if [ -f "$archive.sha256" ]; then
  ( cd "$(dirname "$archive")" && sha256sum --check --status "$(basename "$archive").sha256" ) \
    || die "checksum mismatch: $archive"
  log "checksum ok"
else
  log "no .sha256 file next to the archive; checksum not verified"
fi

if [ "$confirm" != "--yes" ]; then
  [ -t 0 ] || die "refusing to restore without --yes in a non-interactive shell"
  printf 'This replaces the target database with %s. Type RESTORE to continue: ' "$(basename "$archive")" >&2
  read -r answer
  [ "$answer" = "RESTORE" ] || die "restore cancelled"
fi

config="$(mongo_uri_config "$DATABASE_URI")"
trap 'rm -f "$config"' EXIT

log "restore started: $(basename "$archive")"
mongorestore --config="$config" --archive="$archive" --gzip --drop --quiet \
  || die "mongorestore failed; the target database may be partially restored"
log "restore done"
