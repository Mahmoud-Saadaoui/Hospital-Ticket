# TASK-16 — Add reusable role/scope middleware

Release: Release 1 | Size: M
Depends: TASK-15
PLAN refs: §6 Authorization matrix; §5 intro

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
`requireRole.js`, `requireSpecialtyScope.js`, route integration

## Frontend files
none

## Migration
none

## Tests
Full permission matrix (admin/staff/patient) on protected routes.

## Risks
Controller bypass.
