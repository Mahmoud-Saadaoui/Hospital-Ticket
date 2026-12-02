# TASK-32 — Admin/staff add patients: walk-in creation, duplicate warning, immediate booking

Release: Release 1 | Size: L
Depends: TASK-16, TASK-22, TASK-31
PLAN refs: §5 Staff workspace/scanning (walk-ins, patient-profiles); §3 Unverified phone conflicts

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
walk-in controller/routes under `/appointment` or `/users` (including `POST /users/patient-profiles` to add a patient without booking), patient service; ticket email through TASK-31 when an address exists

## Frontend files
admin/staff walk-in and add-patient pages/API/hooks; fr/en/ar/RTL check

## Migration
none

## Tests
No contact, duplicate names, duplicate phone warning, capacity/slot race, staff limited to scoped doctors, ticket printed or emailed.

## Risks
Identity confusion.
