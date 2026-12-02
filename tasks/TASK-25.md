# TASK-25 — Replace slot indexes with equality partial unique indexes

Release: Release 1 | Size: M
Depends: TASK-09, TASK-22, TASK-24
PLAN refs: §4 Appointment (indexes); §7 step 9

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
migration/index script, booking service

## Frontend files
none

## Migration
After TASK-09/22/24 and duplicate approval: replace unconditional doctor/date index with unique `{doctorId,appointmentDateUtc}` and `{patientProfileId,doctorId,clinicLocalDateKey}` filtered by `{occupiesSlot:true}`.

## Tests
Cancelled-slot rebooking, same patient/doctor/day, concurrent races.

## Risks
Index build/version failure.
