# TASK-14 — Specialty admin CRUD and doctor suspension lifecycle

Release: Release 1 | Size: L
Depends: TASK-07, TASK-11, TASK-12
PLAN refs: §5 Public specialties/doctors; §1 doctor suspension decision; §3 Doctor suspension

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
specialty routes; Doctor status/controller/routes; notification hook from TASK-07

## Frontend files
admin specialty/doctor pages; fr/en/ar keys and RTL check

## Migration
Existing doctors active.

## Tests
In-use deletion blocked; suspension blocks new bookings, preserves futures, and emails patients when address exists.

## Risks
Stranded future appointments.
