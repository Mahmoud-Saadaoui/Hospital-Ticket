# TASK-21 — Pilot refresh-session baseline and audit

Release: Release 1 | Size: M
Depends: TASK-08, TASK-10
PLAN refs: §2.2 Additional risks; §5 Authentication

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
`RefreshSession` model/service, refresh/logout/session middleware

## Frontend files
session-expiry/re-auth UX; translated messages and RTL check

## Migration
Invalidate legacy refresh cookies on rollout.

## Tests
Session validity, inactive account, sessions revoked on staff deactivation and admin password reset, safe errors, audit/redacted logs.

## Risks
Session migration.
