#!/usr/bin/env bash
# Update (T50, PLAN §10): backup → pull → migrate → restart → health check.
#
#   deploy/update.sh <target-version>      e.g. deploy/update.sh v1.2.0
#
# The target is exported as UPDATE_TARGET for the commands below, which come
# from the environment or ops.env because the deployment layout is up to the
# operator (bare metal, docker compose, PaaS):
#   UPDATE_PULL_CMD      required  fetch the target, e.g. git fetch --tags && git checkout "$UPDATE_TARGET"
#   UPDATE_RESTART_CMD   required  restart backend and frontend
#   UPDATE_MIGRATE_CMD   optional  default: cd backend && npm run migrate
#   UPDATE_CURRENT_VERSION_CMD optional  prints the running version (default: git describe)
#   HEALTH_URL           required  e.g. https://clinic.example/api/health/ready
#   HEALTH_TIMEOUT       optional  seconds to wait for health (default 60)
# On failure it stops and prints rollback instructions.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
load_ops_env

UPDATE_TARGET="${1:-}"
[ -n "$UPDATE_TARGET" ] || die "usage: deploy/update.sh <target-version>"
export UPDATE_TARGET
[ -n "${UPDATE_PULL_CMD:-}" ] || die "UPDATE_PULL_CMD is required"
[ -n "${UPDATE_RESTART_CMD:-}" ] || die "UPDATE_RESTART_CMD is required"
[ -n "${HEALTH_URL:-}" ] || die "HEALTH_URL is required"
UPDATE_MIGRATE_CMD="${UPDATE_MIGRATE_CMD:-cd \"$REPO_DIR/backend\" && npm run migrate}"
UPDATE_CURRENT_VERSION_CMD="${UPDATE_CURRENT_VERSION_CMD:-git -C \"$REPO_DIR\" describe --tags --always}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-60}"
[[ "$HEALTH_TIMEOUT" =~ ^[1-9][0-9]*$ ]] || die "HEALTH_TIMEOUT must be a positive integer"
require_cmd curl

step="start"
backup=""
previous="$(bash -c "$UPDATE_CURRENT_VERSION_CMD" 2>/dev/null || true)"
previous="${previous:-unknown}"

rollback_help() {
  local code=$?
  [ "$code" -eq 0 ] && return
  cat >&2 <<EOF

================ UPDATE FAILED at step: $step ================
Running version before the update: $previous
Backup taken before the update:   ${backup:-none (failed before the backup finished)}

Rollback:
  1. Redeploy the previous version:
       UPDATE_TARGET=$previous bash -c "\$UPDATE_PULL_CMD"
       bash -c "\$UPDATE_RESTART_CMD"
  2. Check health: curl -fsS "$HEALTH_URL"
  3. Restore the backup ONLY if a migration of the new version is not
     backward-compatible (see CHANGELOG / docs/OPERATIONS.md):
       deploy/restore.sh "${backup:-<archive>}"
     then restart again.
==============================================================
EOF
}
trap rollback_help EXIT

log "update $previous → $UPDATE_TARGET"

step="backup"
backup="$("$DEPLOY_DIR/backup.sh" | tail -n 1)"
[ -s "$backup" ] || die "backup archive missing or empty"
log "backup: $backup"

step="pull"
log "pull: $UPDATE_TARGET"
bash -c "$UPDATE_PULL_CMD"

step="migrate"
log "migrate"
bash -c "$UPDATE_MIGRATE_CMD"

step="restart"
log "restart"
bash -c "$UPDATE_RESTART_CMD"

step="health"
log "health check: waiting up to ${HEALTH_TIMEOUT}s"
deadline=$(( $(date +%s) + HEALTH_TIMEOUT ))
until curl -fsS -o /dev/null --max-time 5 "$HEALTH_URL" 2>/dev/null; do
  [ "$(date +%s)" -lt "$deadline" ] || die "health check did not pass within ${HEALTH_TIMEOUT}s"
  sleep 2
done

step="done"
log "update done: $UPDATE_TARGET is healthy. Run the smoke test next (docs/OPERATIONS.md)."
