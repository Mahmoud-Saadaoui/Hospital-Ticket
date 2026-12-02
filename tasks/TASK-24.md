# TASK-24 — Add appointment status, `occupiesSlot`, timestamps, follow-up refs, audits

Release: Release 1 | Size: L
Depends: TASK-02, TASK-22
PLAN refs: §4 Appointment and AppointmentStatusAudit; §7 step 7

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
Appointment model, status audit, appointment service

## Frontend files
appointment cards/details/status labels; fr/en/ar/RTL check

## Migration
Future -> `booked`; past status requires approved rule; compute local date and occupancy; audit migration.

## Tests
Transition matrix and actor/time audit.

## Risks
Legacy nulls.
