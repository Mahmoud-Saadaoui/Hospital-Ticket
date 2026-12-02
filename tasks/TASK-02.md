# TASK-02 — Centralize `Africa/Tunis` and local/UTC slot conversion

Release: Release 1 | Size: M
Depends: TASK-00
PLAN refs: §1 timezone decision; §2.2 Timezone; §4 ClinicConfig

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
`backend/config/clinic.js`, timezone utilities, appointment helpers

## Frontend files
`frontend/src/config/clinic.js`, date/slot utilities; translations/RTL check if UI changes

## Migration
Backfill `clinicLocalDateKey` only after conversion tests.

## Tests
08:00/15:30/16:00, midnight, browser timezone differences.

## Risks
Ambiguous local input.
