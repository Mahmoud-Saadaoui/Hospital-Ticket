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

## Security review

### Review of 2026-12-10 (T54, before the first sale)

Scope: every API route against the PLAN §4.6 matrix, dependencies, uploads, rate
limits, cookies and headers.

**Authorization.** `backend/tests/authorizationMatrix.test.js` calls every route as
anonymous, the owning patient, another patient, out-of-scope staff, in-scope staff
and admin. Anonymous callers must get `401 UNAUTHORIZED` and refused callers a 403
authorization code. A coverage test lists the routes from the routers and fails
when a new route has no row, so each new route must be added to the matrix. Only
`GET /auth/refresh` and `POST /auth/logout` are excluded: they rely on the cookie
and CSRF and have no role (covered in `t22`). Bulk cancel, the workspace and the
patient search return `200` to out-of-scope staff, but without data outside their
scope (per-item `WRONG_DEPARTMENT`, filtered lists), and the test checks that too.
Result: every route matches the matrix. No authorization fix was needed.

**Findings and resolution**

| # | Finding | Severity | Resolution |
|---|---|---|---|
| 1 | `mongodb` driver 6.20 (through Mongoose 8): SRV validation can redirect database traffic; a timeout can expose other users' replies. Every driver below 7.8 is affected, and Mongoose 8 pins 6.x. | critical | Upgraded to Mongoose 9.13 (driver 7.9). Pre-hooks no longer take `next`; `findOneAndUpdate` uses `returnDocument: "after"`. Same data format, no migration. |
| 2 | `tar` and `@mapbox/node-pre-gyp` (through `bcrypt` 5): path traversal on archive extraction (install time). | critical / high | Upgraded `bcrypt` to 6 (prebuilt binaries, no node-pre-gyp). Same API and hashes. |
| 3 | `multer` 1.4.5-lts.2 is deprecated: DoS advisories on malformed multipart, fixed in 2.x. `npm audit` did not flag it. | high (advisory) | Upgraded to `multer` 2.5. Same API. |
| 4 | Frontend dev tools (`eslint` → `minimatch`, `cross-spawn`). | critical / moderate, dev only | `npm audit fix` (lockfile only). Not shipped in the bundle. |
| 5 | `node-cron` 3 → `uuid` < 11.1.1: bounds check missing when a buffer is passed. The app never passes one. | moderate | Accepted. Below the CI threshold (high). Upgrade with node-cron 4 in a later update window. |
| 6 | `POST /users/patient-profiles/check-duplicates` is not limited to the staff member's specialties. | info | Accepted by design: it prevents duplicate profiles across the clinic, and it returns only names, a masked phone and flags. |
| 7 | `PHONE_IN_USE` on registration tells the caller that a number is already taken (by a doctor). | info | Accepted by design: it stops a mistyped number from landing on a doctor's. The message never says whose number it is, and registration is rate limited. |

After the fixes, `npm audit --omit=dev --audit-level=high` passes in `backend` and
`frontend`. That is the CI gate.

**Settings verified** (in-process with Supertest, because the compose stack is
built by the operator):

| Setting | Expected | Test |
|---|---|---|
| API headers | `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `CSP default-src 'none'`, no `X-Powered-By`; HSTS when `NODE_ENV=production` | `authorizationMatrix` |
| JSON body | over 100 kB → `413 REQUEST_TOO_LARGE` | `authorizationMatrix` |
| Uploads | over 1 MB → 413; SVG, renamed file or non-image → `400 INVALID_FILE_FORMAT`; no file is left on disk | `authorizationMatrix` |
| Cookies | refresh `HttpOnly; SameSite=Lax; Path=/api/auth`, `Secure` in production; CSRF cookie readable by JS (double submit), `Secure` in production | `t16` |
| Rate limits | login 10 per IP and identifier and 50 per IP per 15 min, then 429; register, email, password and Google endpoints are limited too | `t17` |
| CORS | only `APP_ORIGIN` | `t16` |

**Check on each deployed stack** (proxy settings are outside the code):

```bash
curl -sI https://<domain>/ | grep -iE 'strict-transport|content-security|x-frame'
curl -sI https://<domain>/api/health | grep -iE 'strict-transport|x-content-type'
curl -s -o /dev/null -w '%{http_code}\n' http://<domain>/   # expect 301 or 308 to https
```

The frontend CSP must allow only self, Cloudinary images and Google Identity
Services (PLAN §6). After signing in, the browser dev tools must show the `jwt`
cookie as `Secure`, `HttpOnly`, `SameSite=Lax`. The backend must use
`NODE_ENV=production` and the right `TRUST_PROXY`, so that rate limits count the
client IP and not the proxy's.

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
