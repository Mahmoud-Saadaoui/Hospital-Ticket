# TASK-34 — Atomic completion with optional follow-up booked by staff

Release: Release 1 | Size: L
Depends: TASK-24, TASK-26, TASK-28, TASK-31
PLAN refs: §5 Staff workspace/scanning (complete); §4 Appointment (follow-up)

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
appointment service/controller/routes under `/appointment`; follow-up gets a new barcode token and `followUpOf`; ticket emailed (TASK-31) when an address exists, otherwise printable

## Frontend files
staff completion/follow-up modal (doctor within scope, date/time); fr/en/ar/RTL check

## Migration
none

## Tests
Completion transition, follow-up slot race, follow-up doctor out of staff scope rejected, new barcode issued and emailed, chained follow-ups, administrative fields only.

## Risks
Partial transaction/email timing.
