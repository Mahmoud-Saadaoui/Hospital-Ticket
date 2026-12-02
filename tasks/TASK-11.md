# TASK-11 — Add Specialty model/service/API and `ClinicConfig.specialtyMode`

Release: Release 1 | Size: M
Depends: TASK-02
PLAN refs: §4 Specialty and ClinicConfig; §5 Public specialties/doctors; §7 step 5

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
specialty model/service/controller/routes; `ClinicConfig` single record with `specialtyMode` (`single`/`multi`)

## Frontend files
specialty API/hooks; fr/en/ar keys and RTL check

## Migration
Seed hard-coded list with reviewed translations and stable keys; in `single` mode seed/keep one default specialty. Admin may switch `single`->`multi` freely; `multi`->`single` only when at most one active specialty remains.

## Tests
CRUD, active ordering, duplicate keys, mode switch rules.

## Risks
Bad translations.
