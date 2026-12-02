# TASK-28 — Resolve/check-in endpoint and least-privilege projection

Release: Release 1 | Size: L
Depends: TASK-16, TASK-24, TASK-26
PLAN refs: §5 Staff workspace/scanning (scan/resolve, check-in); §1 scan disclosure; §6

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
scan controller/routes under `/appointment`, scope middleware, audit

## Frontend files
scanner API/hooks/page; translated disclosures and RTL check

## Migration
none

## Tests
Scan sets `booked -> checked_in` (patient present); wrong department masking (multi mode), concurrent idempotent check-in, legacy code.

## Risks
Privacy leak.
