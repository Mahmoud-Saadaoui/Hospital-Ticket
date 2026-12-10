# Operations guide

Backups, restore, updates, rollback, logs and the breach procedure for one clinic
instance. The plan behind it is `docs/PLAN.md` §7 and §10.

The scripts in `deploy/` assume no container layout. Docker, docker-compose and the
reverse proxy are set up by the operator, so every deployment-specific command
comes from settings (see [Settings](#settings)). They run on bare metal, with
docker compose, or with a PaaS shell.

## Settings

Copy `deploy/ops.env.example` to `deploy/ops.env` (git-ignored) and fill it in, or
export the same variables. Variables already set in the environment win.
`OPS_ENV_FILE=/path` points the scripts at another file, for example the backend
`.env`, which already has `DATABASE_URI`. The file is parsed, never executed, and
only these names are read:

| Variable | Used by | Meaning |
|---|---|---|
| `DATABASE_URI` | backup, restore | Database to dump or to restore into. It is passed to the Mongo tools through a private temp file, so it never appears in the process list or the logs. |
| `BACKUP_DIR` | backup | Archive folder (default `<repo>/backups`, mode 700). |
| `BACKUP_KEEP` | backup | Number of archives to keep (default 30). |
| `UPDATE_PULL_CMD` | update | Fetch `$UPDATE_TARGET` (git checkout and build, or image pull). |
| `UPDATE_MIGRATE_CMD` | update | Default `cd backend && npm run migrate`. |
| `UPDATE_RESTART_CMD` | update | Restart the backend and the frontend. |
| `UPDATE_CURRENT_VERSION_CMD` | update | Prints the running version (default `git describe --tags --always`). |
| `HEALTH_URL` | update | Readiness URL, for example `https://<domain>/api/health/ready`. |
| `HEALTH_TIMEOUT` | update | Seconds to wait for health (default 60). |

Tools needed on the host that runs the scripts: `bash`, `mongodump`/`mongorestore`
(MongoDB Database Tools 100.x), `curl`, `sha256sum`. The drill also needs `mongod`,
`mongosh` and `node`.

## Backups

```bash
deploy/backup.sh          # prints the archive path on stdout
```

- Writes `BACKUP_DIR/backup-YYYYMMDDTHHMMSSZ.archive.gz` (a gzip `mongodump`
  archive) and a `.sha256` next to it. The archive is written as `.partial` and
  renamed only when the dump succeeded and is not empty.
- Keeps the newest `BACKUP_KEEP` archives and deletes older ones.

**Schedule:** one backup a day, 30 kept (PLAN §7). Example crontab for the
operator account, at 02:30 server time:

```cron
30 2 * * * cd /srv/clinic && deploy/backup.sh >> /var/log/clinic-backup.log 2>&1
```

**Encryption and off-site copy:** archives are not encrypted by the script. Keep
`BACKUP_DIR` on encrypted storage (disk or volume encryption), and copy archives
to a second location (another server or object storage with encryption at rest
and the same 30-day retention). Anonymized or deleted patient data disappears
from backups as old archives expire; the privacy notice says so.

## Restore

```bash
deploy/restore.sh /var/backups/clinic/backup-20261210T023000Z.archive.gz        # asks to type RESTORE
deploy/restore.sh /var/backups/clinic/backup-20261210T023000Z.archive.gz --yes  # non-interactive
```

- **Destructive:** each collection in the archive replaces the one in the target
  database (`--drop`). Stop the backend first so no request writes in between.
- Checks the `.sha256` when it exists and refuses an empty or modified archive.
- After the restore, run the migrations (`npm run migrate`) if the backup comes
  from an older version, then start the backend. In production the backend
  refuses to start while a migration is pending.

## Restore drill

```bash
deploy/drill.sh
```

The drill starts two throwaway local `mongod` replica sets in a temp folder. It
never reads `ops.env` or `backend/.env`. It then:

1. Migrates the source database and adds sample rows.
2. Runs `deploy/backup.sh`.
3. Starts a fresh, empty database.
4. Runs `deploy/restore.sh --yes` into it.
5. Compares the document count of every collection.
6. Boots the backend in production mode on the restored database and waits for
   `/health/ready`.

Exit code 0 means it passed. Run it after every change to the scripts, on each new
server before hand-over (PLAN §9, step 6), and at least once a quarter.

**Recorded drill, 2026-12-10** (MongoDB 8.2, Database Tools 100.19.1, Node 24.15.0):

```
1/6 source database
Applied 0001-baseline-indexes.
2/6 backup
backup done: 2379 bytes
3/6 fresh empty database
4/6 restore
checksum ok
restore done
5/6 compare
restored collections match (19 collections)
6/6 app boot on the restored database (production mode, refuses pending migrations)
DRILL PASSED: backup → restore into a fresh database → app ready
```

To drill against a real backup, restore it into a fresh database or volume with
`DATABASE_URI=<fresh> deploy/restore.sh <archive> --yes`. Then start a backend on
it and check `/api/health/ready` and an admin login.

## Update

```bash
deploy/update.sh v1.2.0
```

Steps (PLAN §10), each stopping on failure:

1. **Backup:** `deploy/backup.sh`, which must produce a non-empty archive.
2. **Pull:** `UPDATE_PULL_CMD` with `UPDATE_TARGET=v1.2.0`.
3. **Migrate:** `UPDATE_MIGRATE_CMD`.
4. **Restart:** `UPDATE_RESTART_CMD`.
5. **Health:** polls `HEALTH_URL` until it answers 2xx or `HEALTH_TIMEOUT` passes.

When it succeeds, run the smoke test by hand: log in as admin, create a booking,
and check that the ticket email arrives. Roll updates out one customer at a time,
starting with the internal staging instance.

### Rollback

On failure, `update.sh` prints the failed step, the version that was running, the
backup path and these instructions:

1. Redeploy the previous version: run `UPDATE_PULL_CMD` with
   `UPDATE_TARGET=<previous>`, then `UPDATE_RESTART_CMD`.
2. Check `HEALTH_URL`.
3. Restore the backup **only** when the new version ran a migration that is not
   backward-compatible. Migrations are expand-then-contract, so the previous
   version normally runs on the migrated database, and a restore would lose
   bookings made since the backup. The CHANGELOG flags releases that need it.

## End-to-end smoke test

One Playwright scenario (`e2e/tests/smoke.spec.js`) runs the main flow in
Chromium: a patient registers, opens the verification link from the email, and
books today's first slot. A staff member logs in by username, scans the ticket,
marks the patient present, and completes the visit with a follow-up. The
patient then sees the new ticket.

```bash
cd backend && npm ci && cd ../frontend && npm ci && cd ../e2e && npm ci
npx playwright install chromium    # once per Playwright version
npm test                           # in e2e/
```

By default `npm test` starts a throwaway local stack (`e2e/stack.js`) and removes
it at the end. The stack has:

- a one-node replica set from `mongodb-memory-server` (it uses `/usr/bin/mongod`
  or `MONGOMS_SYSTEM_BINARY` when present);
- the SMTP sink `e2e/smtp-sink.js`;
- migrations, then `npm run setup` with a random admin password;
- the backend in production mode;
- the frontend built and served by `vite preview`, which proxies `/api` like the
  reverse proxy.

The stack never reads `backend/.env`. The clinic timezone is an `Etc/GMT` zone
where it is about 10:00, so "today" always has slots left for the check-in. The
data is added through the admin API (`e2e/seed.js`). Process logs go to
`e2e/test-results/stack-logs/`, and a failed run keeps a trace in
`e2e/test-results/`.

**Against a deployed stack** (for example the compose stack): run the sink there
as a service (`SMTP_PORT=2525 HTTP_PORT=8025 SINK_HOST=0.0.0.0 node smtp-sink.js`).
Point the backend's `EMAIL_HOST`/`EMAIL_PORT` at it with `EMAIL_SECURE=false`,
then:

```bash
E2E_BASE_URL=https://staging.example E2E_MAIL_URL=http://<sink>:8025 \
E2E_ADMIN_USERNAME=<admin> E2E_ADMIN_PASSWORD=<password> npm test
```

This adds a specialty, a doctor and a staff account, and sets the clinic hours
to all day, so use a throwaway stack only. Never point a real clinic's email at
the sink.

CI runs this test (job `e2e`) only on tags.

## Logs

The backend writes one JSON line per event to stdout (info, debug) and stderr
(warn, error): `{time, level, msg, reqId?, ...}`. Passwords, tokens, emails and
phones are redacted. `LOG_LEVEL` sets the level (default `info`). Where to read
them depends on how the backend runs:

- systemd: `journalctl -u <service> --since "1 hour ago"`
- docker compose: `docker compose logs --since 1h backend`

Every response carries `X-Request-Id`. To trace one request, search for its id:
`... | grep '"reqId":"<id>"'`. Requests log `{method, route, status, ms}`, and 5xx
responses log at error level.

Only the operator and the vendor's support staff may read logs. Do not paste logs
into tickets or chats without removing request ids that a third party could link
to a person.

## Personal data breach procedure

The clinic is the data controller and the vendor is the processor (PLAN §7).
**The legal timelines below must be confirmed by each customer's legal review**
(Tunisian Organic Law 2004-63 / INPDP, and the GDPR for export customers, where the
authority must be notified within 72 hours).

1. **Detect and contain (vendor or clinic, immediately).** Revoke the access that
   was used: disable the account, rotate `ACCESS_TOKEN_SECRET` (this logs everyone
   out), rotate database, SMTP and Cloudinary credentials, and block the source.
   Keep the logs and a backup of the current state as evidence. Do not delete them.
2. **Inform the controller (vendor → clinic, without undue delay, target 24 hours).**
   Say what happened, which data categories are affected (name, email, phone,
   appointments; no medical data is stored), the approximate number of patients,
   and what was done.
3. **Assess (clinic, with the vendor).** Decide the risk to patients from the data
   involved and from whether it was encrypted or only exposed.
4. **Notify (clinic).** Notify the INPDP and, where the risk is high, the affected
   patients within the deadlines confirmed by its legal counsel. The vendor
   provides the facts and a draft text.
5. **Record (both).** Write the date, facts, effects, actions taken and
   notifications in the clinic's incident register, even if nothing had to be
   notified.
6. **Follow up (vendor).** Fix the root cause, ship it with `deploy/update.sh`,
   and add a regression test.

Contacts (fill in per customer at hand-over): clinic data protection contact,
vendor support contact, and hosting provider support.
