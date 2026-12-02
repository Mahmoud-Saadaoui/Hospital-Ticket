# TASK-22 — Create PatientProfile and migrate appointment ownership before status work

Release: Release 1 | Size: L
Depends: TASK-05, TASK-08
PLAN refs: §4 PatientProfile and Appointment; §7 step 6

Read `tasks/_global.md` first. Do not touch any other task.

## Note
**Ordering note (added during split):** also switch the patient-derivation service created in TASK-20 from `Appointment.patient` to `patientProfileId`, and keep its tests green.

## Backend files
`PatientProfile.js`, profile service, appointment model/service

## Frontend files
profile/appointment types/hooks; fr/en/ar keys and RTL check

## Migration
One profile per existing User; migrate every appointment from `patient` to `patientProfileId`; quarantine orphans; retain legacy field for rollback; patient phones remain non-unique.

## Tests
Idempotence, orphan handling, history preservation, duplicate phone warning.

## Risks
Broken references or accidental merge.
