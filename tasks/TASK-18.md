# TASK-18 — Admin password reset for staff and voluntary self password change

Release: Release 1 | Size: S
Depends: TASK-17
PLAN refs: §5 Staff/admin management; §5 Authentication (`/auth/password/change`)

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
`POST /users/staff/:id/password` (admin), `POST /auth/password/change` (current password required), password service

## Frontend files
admin reset-password action, staff 'change my password' form; translated errors and RTL check

## Migration
none; no `mustChangePassword`, no forced change, no plaintext temporary password stored.

## Tests
Reset by admin only, self-change requires current password, weak password rejected, old password stops working, passwords never logged.

## Risks
Existing tokens stay valid until TASK-21 session revocation.
