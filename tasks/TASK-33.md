# TASK-33 — In-person link workflow only

Release: Release 1 | Size: M
Depends: TASK-16, TASK-22
PLAN refs: §5 Staff workspace/scanning (link-user); §3 Walk-in link and Walk-in identity proof

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
link controller/routes under `/users`; identity-check audit

## Frontend files
staff/admin link UI; fr/en/ar/RTL check

## Migration
none

## Tests
No phone-only link, authorization, explicit identity attestation.

## Risks
Social engineering.
