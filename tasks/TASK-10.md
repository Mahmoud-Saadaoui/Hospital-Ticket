# TASK-10 — Implement Release-1 CSRF protection for cookie endpoints

Release: Release 1 | Size: M
Depends: TASK-08
PLAN refs: §2.2 Additional risks (CSRF); §5 Authentication (refresh/logout)

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
refresh/logout middleware/routes, CSRF utility, cookie config

## Frontend files
CSRF token transport/session-expiry UI keys and RTL check

## Migration
Existing refresh cookies may be invalidated once.

## Tests
Origin/Referer validation, SameSite, missing/wrong CSRF token, cookie attributes.

## Risks
Proxy/origin configuration.
