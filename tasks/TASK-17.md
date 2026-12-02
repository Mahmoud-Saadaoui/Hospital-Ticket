# TASK-17 — Admin creates staff directly (name, email, password)

Release: Release 1 | Size: M
Depends: TASK-06, TASK-15, TASK-16
PLAN refs: §5 Staff/admin management; §4 User; §3 Staff account creation

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
staff/auth controllers/routes under `/users`, password service (hash + strength rule)

## Frontend files
admin staff pages/API/hooks: list, create, edit, activate/deactivate, specialty multi-select (hidden in single mode); fr/en/ar keys and RTL check

## Migration
No public staff registration; no invitation or temporary-token collection. Account is created `isActive:true`, `emailVerified:true`, role `staff`. Uses ContactRegistry from TASK-06.

## Tests
Admin-only, duplicate email across Users/Doctors/Staff, weak password, scope required in multi mode, staff can log in immediately and reach the staff dashboard route, password never returned or logged, inactive account denied.

## Risks
Admin knows the initial password (mitigated by voluntary self-change in TASK-18).
