# TASK-23 — Link profiles for all new online registrations and resolve booking owner

Release: Release 1 | Size: M
Depends: TASK-22
PLAN refs: §5 Authentication (`/auth/register`); §5 Appointments/patient (`/appointment/new`)

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
register service/controller and appointment booking service

## Frontend files
registration/booking hooks/UI; translated profile errors and RTL check

## Migration
none after TASK-22.

## Tests
Every new registration creates a linked PatientProfile in the same transaction; booking resolves `patientProfileId` from authenticated `req.userId` and never trusts a client-supplied patient ID.

## Risks
Partial registration/profile transaction.
