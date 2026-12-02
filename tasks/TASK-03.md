# TASK-03 — Disable destructive cron only

Release: Release 1 | Size: S
Depends: TASK-00
PLAN refs: §2.2 Cron; §7 step 10

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
`backend/server.js`, `backend/config/cronJobs.js`

## Frontend files
none

## Migration
Disable deletion behavior; do not introduce no-show status yet.

## Tests
Scheduled cleanup never deletes appointments.

## Risks
Job remains registered.
