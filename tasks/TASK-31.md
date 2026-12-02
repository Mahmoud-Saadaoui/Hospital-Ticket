# TASK-31 — Automatic confirmation and email delivery of the ticket (barcode)

Release: Release 1 | Size: M
Depends: TASK-07, TASK-24, TASK-26
PLAN refs: §4 NotificationDelivery; §5 Appointments/patient (resend-ticket); §1 ticket email decision

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
appointment service, notification adapter (TASK-07), barcode images (TASK-26), `POST /appointment/:id/resend-ticket` (owner/admin/staff in scope)

## Frontend files
'ticket sent by email' state, resend action, barcode always visible in My Appointments; fr/en/ar/RTL check

## Migration
Backfill confirmation state.

## Tests
Booking sends a localized email containing QR + Code 128 and the appointment time in `Africa/Tunis`; email failure never blocks booking and is recorded in `NotificationDelivery`; barcode remains visible in the app; normal booking has no approval bottleneck.

## Risks
Provider deliverability; mistyped address before email verification exists (mitigated by in-app barcode and staff resend/print).
