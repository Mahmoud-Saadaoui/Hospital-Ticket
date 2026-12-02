# TASK-19 — Replace admin checks and user deletion with deactivation

Release: Release 1 | Size: M
Depends: TASK-15, TASK-16
PLAN refs: §2.2 Authorization; §6 Authorization matrix

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
all protected controllers/routes; `userController.js`

## Frontend files
role/scope guards, Header, admin layout; translated guard/deactivation messages and RTL check

## Migration
Keep `DELETE /users/:id` compatibility route but make it deactivate, or reject with `ACCOUNT_DEACTIVATION_REQUIRED`; never delete a User with appointment history.

## Tests
History remains linked, inactive account denied immediately, direct URL denial.

## Risks
Orphaned history or hidden admin route.
