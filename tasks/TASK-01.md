# TASK-01 — Backup, migration/versioning, and duplicate report

Release: Release 1 | Size: M
Depends: TASK-00
PLAN refs: §7 steps 1-2

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
`backend/migrations/*`, DB config, ops docs

## Frontend files
none

## Migration
Snapshot first; report normalized User/Doctor emails and phones, duplicate slots, specialties, orphans, legacy barcodes; no writes until approval.

## Tests
Idempotence, report fixtures, restore rehearsal.

## Risks
Hidden duplicates; restore failure.
