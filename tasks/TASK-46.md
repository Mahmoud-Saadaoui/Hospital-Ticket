# TASK-46 — Refresh-token rotation, revocation, reuse detection, and session families

Release: After pilot | Size: L
Depends: TASK-21, TASK-40
PLAN refs: §2.2 Additional risks; §5 Authentication (refresh/logout)

Read `tasks/_global.md` first. Do not touch any other task.

## Main files
session/re-auth UX; fr/en/ar/RTL check

## Tests
Store only hashed session identifiers, rotate every refresh, revoke prior token/family on reuse/logout. Rotation/replay/family-revocation tests.
