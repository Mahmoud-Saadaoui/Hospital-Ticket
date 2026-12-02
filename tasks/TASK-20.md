# TASK-20 — Derive doctor patients and scoped patient lists; retire `doctor.patients`

Release: Release 1 | Size: M
Depends: TASK-16
PLAN refs: §5 Public specialties/doctors (patients route); §4 PatientProfile

Read `tasks/_global.md` first. Do not touch any other task.

## Note
**Ordering note (added during split):** the original TASKS.md said this task derives patients from `PatientProfile`, which only exists after TASK-22. Until TASK-22, derive from `Appointment.patient` (legacy User reference). TASK-22 must then switch this service to `patientProfileId`.

## Backend files
doctor patient service/controller/routes; scoped patient list for staff

## Frontend files
replace admin DoctorPatientsPage data/API; staff patient list limited to their specialties (all in single mode); translated page and RTL check

## Migration
Backfill/report references; stop writing `doctor.patients`; remove field only after all reads migrate.

## Tests
Derived list from appointments (and PatientProfile once TASK-22 exists), cancelled/history filtering, admin and staff scope authorization.

## Risks
Slow queries or identity overexposure.
