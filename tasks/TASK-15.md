# TASK-15 — Add roles (`admin`, `staff`, `patient`) and specialty scopes

Release: Release 1 | Size: M
Depends: TASK-08, TASK-11
PLAN refs: §4 User; §6 Authorization matrix; §7 step 3

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
User/auth service, JWT loading, scope resolver (reads `ClinicConfig.specialtyMode`)

## Frontend files
AuthContext/role helpers; translated role labels and RTL check

## Migration
Map `isAdmin` to admin; all others to patient; staff previously promoted by hand in the database are reported and mapped to `staff` with scopes assigned by the admin; report ambiguity.

## Tests
Current-user role loading, stale-claim behavior, scope = assigned specialties (multi) or all (single).

## Risks
Privilege from stale claims.
