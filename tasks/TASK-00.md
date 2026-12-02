# TASK-00 — Test foundation

Release: Release 1 | Size: M
Depends: none
PLAN refs: §9 Test strategy and tooling

Read `tasks/_global.md` first. Do not touch any other task.

## Goal
Establish reliable backend and frontend testing before feature work.

## Backend files
Use Vitest (one fast JavaScript toolchain) with Supertest and `mongodb-memory-server` configured as a replica set. Transactions require a replica set; a standalone in-memory MongoDB is insufficient. Add test environment, database reset, auth fixtures, and HTTP helpers.

## Frontend files
Use Vitest, React Testing Library, jsdom, and shared i18n/router/query-client providers. Add an RTL/accessibility helper. Add Playwright later only if camera/thermal-print browser coverage cannot be covered otherwise.

## Tests
Prove transaction commit/abort and fr/en/ar component rendering.
