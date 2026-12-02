# TASK-27 — Implement status transitions, cancellation, and timezone no-show

Release: Release 1 | Size: M
Depends: TASK-02, TASK-24
PLAN refs: §5 Appointments/patient (cancel); §2.2 Cancellation and Cron; §7 step 10

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
appointment controller/service, cron, routes under `/appointment`

## Frontend files
patient appointment cards/actions; fr/en/ar/RTL check

## Migration
Replace DELETE cancellation with status update; no-show only now that status exists; preserve audit.

## Tests
Allowed transitions, idempotent no-show, no deletion, timezone cutoff.

## Risks
Wrong cutoff.
