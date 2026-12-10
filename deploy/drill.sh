#!/usr/bin/env bash
# Restore drill (T50): proves that a backup restores into a fresh, empty
# database and that the app boots on it. Uses throwaway local mongod
# processes only; it never touches DATABASE_URI from ops.env or backend/.env.
#
#   deploy/drill.sh
#
# Needs: mongod, mongosh, mongodump, mongorestore, node, curl, and
# `npm ci` done in backend/. Exit code 0 means the drill passed.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

for cmd in mongod mongosh mongodump mongorestore node curl; do require_cmd "$cmd"; done
[ -d "$REPO_DIR/backend/node_modules" ] || die "run npm ci in backend/ first"

work="$(mktemp -d "${TMPDIR:-/tmp}/ops-drill.XXXXXX")"
pids=()
cleanup() {
  for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
  wait 2>/dev/null || true
  rm -rf "$work"
}
trap cleanup EXIT

free_port() { node -e 'const s=require("net").createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})'; }

start_mongo() { # <name> <port>
  mkdir -p "$work/$1"
  mongod --dbpath "$work/$1" --port "$2" --bind_ip 127.0.0.1 --replSet "rs-$1" \
    --logpath "$work/$1.log" --quiet >/dev/null &
  pids+=("$!")
  local i
  for i in $(seq 1 60); do
    mongosh --quiet --port "$2" --eval 'db.adminCommand({ping:1}).ok' >/dev/null 2>&1 && break
    sleep 0.5
  done
  mongosh --quiet --port "$2" --eval \
    "rs.initiate({_id:'rs-$1',members:[{_id:0,host:'127.0.0.1:$2'}]})" >/dev/null
  for i in $(seq 1 60); do
    [ "$(mongosh --quiet --port "$2" --eval 'db.hello().isWritablePrimary')" = "true" ] && return 0
    sleep 0.5
  done
  die "mongod $1 did not become primary"
}

# Runs from $work so dotenv does not pick up backend/.env. Call it in a subshell (it execs).
backend_env() {
  exec env -i PATH="$PATH" HOME="$work" NODE_ENV=production LOG_LEVEL=warn RUN_JOBS=false \
    APP_ORIGIN=http://127.0.0.1 ACCESS_TOKEN_SECRET=drill-secret-drill-secret-drill-secret-0001 \
    DATABASE_URI="$1" "${@:2}"
}

count_docs() { # <port> → "collection:count ..." sorted
  mongosh --quiet --port "$1" clinic --eval \
    'db.getCollectionNames().sort().map(c => c + ":" + db.getCollection(c).countDocuments()).join(" ")'
}

src_port="$(free_port)"; dst_port="$(free_port)"; app_port="$(free_port)"
src_uri="mongodb://127.0.0.1:$src_port/clinic?replicaSet=rs-source"
dst_uri="mongodb://127.0.0.1:$dst_port/clinic?replicaSet=rs-fresh"

log "1/6 source database"
start_mongo source "$src_port"
( cd "$work" && backend_env "$src_uri" node "$REPO_DIR/backend/migrations/runner.js" >&2 )
mongosh --quiet --port "$src_port" clinic --eval '
  db.specialties.insertMany([{ key: "drill-a", name: { fr: "Drill A" }, active: true, displayOrder: 1 },
                             { key: "drill-b", name: { fr: "Drill B" }, active: true, displayOrder: 2 }]);
  db.drill_marker.insertOne({ createdAt: new Date() });' >/dev/null
before="$(count_docs "$src_port")"

log "2/6 backup"
archive="$(DATABASE_URI="$src_uri" BACKUP_DIR="$work/backups" OPS_ENV_FILE=/dev/null "$DEPLOY_DIR/backup.sh" | tail -n 1)"
[ -s "$archive" ] || die "backup archive missing"

log "3/6 fresh empty database"
start_mongo fresh "$dst_port"
[ -z "$(count_docs "$dst_port")" ] || die "fresh database is not empty"

log "4/6 restore"
DATABASE_URI="$dst_uri" OPS_ENV_FILE=/dev/null "$DEPLOY_DIR/restore.sh" "$archive" --yes

log "5/6 compare"
after="$(count_docs "$dst_port")"
[ "$before" = "$after" ] || die "restored data differs: before [$before] after [$after]"
log "restored collections match ($(wc -w <<<"$after") collections)"

log "6/6 app boot on the restored database (production mode, refuses pending migrations)"
( cd "$work" && backend_env "$dst_uri" PORT="$app_port" node "$REPO_DIR/backend/server.js" >"$work/app.log" 2>&1 ) &
pids+=("$!")
for i in $(seq 1 60); do
  if curl -fsS -o /dev/null --max-time 2 "http://127.0.0.1:$app_port/health/ready" 2>/dev/null; then
    log "DRILL PASSED: backup → restore into a fresh database → app ready"
    exit 0
  fi
  sleep 0.5
done
tail -n 20 "$work/app.log" >&2
die "app did not become ready on the restored database"
