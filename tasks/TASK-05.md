# TASK-05 — Add normalized identity fields and compatibility utilities

Release: Release 1 | Size: M
Depends: TASK-00, TASK-04
PLAN refs: §4 User; §2.2 User identity and Phone normalization

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
`User.js`, `Doctor.js`, phone/email utilities, identity service

## Frontend files
none

## Migration
Add nullable normalized fields; no strict registry indexes yet.

## Tests
Normalization and compatibility reads.

## Risks
Race before registry exists.
