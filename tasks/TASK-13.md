# TASK-13 — Remove hard-coded specialty consumers

Release: Release 1 | Size: M
Depends: TASK-11, TASK-12
PLAN refs: §2.2 Specialties; §5 Public specialties/doctors

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
doctor services/controllers

## Frontend files
Home, doctors pages, filters/cards/forms; remove static list; hide specialty selectors/filters in `single` mode; fr/en/ar/RTL check

## Migration
none beyond TASK-11/12.

## Tests
Active public list, admin inactive behavior, single-mode UI.

## Risks
Cache staleness.
