# TASK-35 — Daily dashboards for staff and admin

Release: Release 1 | Size: L
Depends: TASK-16, TASK-20, TASK-28, TASK-29, TASK-30, TASK-31, TASK-32, TASK-33, TASK-34
PLAN refs: §5 Staff workspace/scanning (workspace/today, workspace/search); §6 Authorization matrix

Read `tasks/_global.md` first. Do not touch any other task.

## Note
**Pilot gate.** It must not depend on post-pilot reporting TASK-38.

## Backend files
workspace controller/service/routes under `/appointment`, today/status/search by name/phone/barcode/specialty, scoped projections and counts. Staff see their specialties only (all appointments in single mode); admin sees everything.

## Frontend files
staff dashboard (today list, scanner box, walk-in registration, check-in, completion/follow-up, print/resend ticket, scoped patient list) and an **admin home hub** with today's counts across all specialties and navigation to specialties, doctors, staff, patients and appointments (pages from TASK-11-20). Responsive tablet/desktop layout, Header/menu guards; ship fr/en/ar keys and RTL checks with this task.

## Migration
none

## Tests
Scope/performance/pagination, staff of another specialty sees nothing from this one, single-mode staff sees all, Arabic RTL workflow.

## Risks
Overbroad projections or data exposure. Split the frontend admin hub into its own commit if it grows.
