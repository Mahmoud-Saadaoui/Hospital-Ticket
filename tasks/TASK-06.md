# TASK-06 — Create ContactRegistry and update it on every write path

Release: Release 1 | Size: L
Depends: TASK-01, TASK-05
PLAN refs: §4 ContactRegistry; §3 Cross-collection contact uniqueness; §7 step 4

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
`models/ContactRegistry.js`, contact service, `authcontroller.js`, `userController.js`, `doctorController.js`, staff controller/routes

## Frontend files
API error keys/RTL check for contact conflicts

## Migration
**After TASK-01 duplicate-report approval:** create registry records and unique indexes. Registry must be updated atomically on every existing/new write path: `POST /auth/register`; `PUT /users/:id` email/phone changes; staff creation (TASK-17); `POST /doctor/new`; `PUT /doctor/doctors/:id`. Email registry records cover online User, Doctor, Staff; phone records cover Doctor/Staff only. On changes, reserve the new key before releasing the old one; reject conflicts and handle E11000. Patient phone is excluded and may duplicate with a warning.

## Tests
Race tests for all paths; specifically a User cannot change email to an existing Doctor/Staff email; create/update conflicts and rollback.

## Risks
Partial registry update; stale contact ownership.
