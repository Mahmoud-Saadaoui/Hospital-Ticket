# TASK-12 — Migrate doctors to one `specialtyId`

Release: Release 1 | Size: M
Depends: TASK-11
PLAN refs: §4 Doctor; §7 step 5

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
Doctor model/service/controller/routes

## Frontend files
doctor APIs/hooks/types; translated labels/RTL check

## Migration
Map legacy strings; report unmapped values; retain compatibility read temporarily.

## Tests
One specialty, inactive rejection, orphan report.

## Risks
Legacy spelling mismatch.
