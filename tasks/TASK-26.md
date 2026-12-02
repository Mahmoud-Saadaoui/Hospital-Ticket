# TASK-26 — Implement secure barcode token and QR/Code128 images

Release: Release 1 | Size: M
Depends: TASK-24
PLAN refs: §4 Appointment; §7 step 8; §1 barcode decision

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
barcode generator/service, Appointment model

## Frontend files
ticket/barcode components; fr/en/ar/RTL check

## Migration
Preserve `HOSP-...` as legacy; random ~16-character tokens for new appointments.

## Tests
Entropy, legacy lookup, QR/Code128 decoding.

## Risks
Scanner compatibility.
