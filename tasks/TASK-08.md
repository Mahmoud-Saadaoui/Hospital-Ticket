# TASK-08 — Preserve current login and role compatibility for pilot

Release: Release 1 | Size: M
Depends: TASK-05
PLAN refs: §4 User; §5 Authentication and account; §7 steps 3 and 11

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
auth controller/service, JWT middleware, User model

## Frontend files
`AuthContext.jsx`, existing auth API/UI keys and RTL check if changed

## Migration
Existing users become `emailVerified:true`; map `isAdmin`; retain password login; no Google/profile redesign yet.

## Tests
Existing login/refresh/admin compatibility.

## Risks
Pilot security debt.
