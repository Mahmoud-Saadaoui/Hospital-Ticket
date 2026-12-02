# TASK-09 — Verify MongoDB version and select index strategy

Release: Release 1 | Size: S
Depends: TASK-01
PLAN refs: §4 Appointment (indexes); §7 step 9

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
migration/index scripts, appointment model documentation

## Frontend files
none

## Migration
Inspect `db.buildInfo`/server version. Use equality partial filters with `{occupiesSlot:true}` by default; stop safely and document fallback if unsupported.

## Tests
Supported/unsupported version diagnostics and index rehearsal.

## Risks
Runtime differs from local.
