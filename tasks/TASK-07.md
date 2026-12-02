# TASK-07 — Add provider-neutral email notification adapter

Release: Release 1 | Size: M
Depends: TASK-00
PLAN refs: §4 NotificationDelivery; §2.2 Email; §8 External preparation

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
notification service, `NotificationDelivery`, fix `utils/sendEmail.js`

## Frontend files
Notification states/keys/RTL check if surfaced

## Migration
none

## Tests
Adapter contract, localized template, explicit Tunis timezone, failure does not expose secrets.

## Risks
Provider configuration and PII.
