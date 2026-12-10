# Shared helpers for the operations scripts (T50). Sourced, not executed.
# These scripts assume no container layout: every deployment-specific action
# comes from a variable (see deploy/ops.env.example).

DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$DEPLOY_DIR/.." && pwd)"

log() { printf '[%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }
die() { log "ERROR: $*"; exit 1; }

# Loads KEY=VALUE lines from OPS_ENV_FILE (default deploy/ops.env) without
# executing the file. Variables already set in the environment win.
# Only the names below are read, so a full backend .env can be pointed at
# safely: nothing else from it reaches the scripts.
OPS_KEYS="DATABASE_URI BACKUP_DIR BACKUP_KEEP HEALTH_URL HEALTH_TIMEOUT \
UPDATE_CURRENT_VERSION_CMD UPDATE_PULL_CMD UPDATE_MIGRATE_CMD UPDATE_RESTART_CMD"

load_ops_env() {
  local file="${OPS_ENV_FILE:-$DEPLOY_DIR/ops.env}"
  [ -f "$file" ] || return 0
  local line key value
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$line" in ''|'#'*) continue ;; esac
    key="${line%%=*}"
    key="${key#export }"
    key="$(printf '%s' "$key" | tr -d '[:space:]')"
    case " $OPS_KEYS " in *" $key "*) ;; *) continue ;; esac
    [ -n "${!key:-}" ] && continue
    value="${line#*=}"
    # Strip one pair of surrounding quotes.
    if [[ "$value" =~ ^\"(.*)\"$ ]] || [[ "$value" =~ ^\'(.*)\'$ ]]; then
      value="${BASH_REMATCH[1]}"
    fi
    printf -v "$key" '%s' "$value"
    export "${key?}"
  done < "$file"
}

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "'$1' is not installed or not on PATH"
}

# Writes a mongodump/mongorestore YAML config holding the URI to a private
# temp file and prints its path. This keeps the URI (and its password) out of
# the process list and the logs. The caller removes the file.
mongo_uri_config() {
  local uri="$1" file
  file="$(mktemp "${TMPDIR:-/tmp}/ops-mongo.XXXXXX")"
  chmod 600 "$file"
  # YAML double-quoted string: escape backslashes and quotes.
  local escaped="${uri//\\/\\\\}"
  escaped="${escaped//\"/\\\"}"
  printf 'uri: "%s"\n' "$escaped" > "$file"
  printf '%s' "$file"
}

file_size() { stat -c %s "$1" 2>/dev/null || stat -f %z "$1"; }
