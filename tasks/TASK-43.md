# TASK-43 — Ticket delivery status, automatic retry and delivery reporting

Release: After pilot | Size: S
Depends: TASK-07, TASK-31
PLAN refs: §4 NotificationDelivery

Read `tasks/_global.md` first. Do not touch any other task.

## Main files
notification retry job, delivery status in staff/admin views; fr/en/ar/RTL check (basic delivery and resend already shipped in TASK-31)

## Tests
Retry limits, bounce classification, email failure never blocks booking.
