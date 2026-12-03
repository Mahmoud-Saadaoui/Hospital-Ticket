# PROGRESS

Mark a task `[x]` only after it has been reviewed and committed. Check the `Depends:` line of a task before starting it.

Database note: the database was recreated from scratch (no real users, no legacy data). Backfill/inventory/duplicate-report migrations are not needed; indexes are defined directly in the models.

Notes in parentheses: `verify` = marked done from the files seen, confirm against `git log`/tests; `check` = status unknown, confirm before relying on it.

## Release 1
- [x] TASK-00 — Test foundation
- [x] TASK-01 — Backup, migration/versioning, and duplicate report (skipped: fresh database, scripts removed)
- [x] TASK-02 — Centralize `Africa/Tunis` and local/UTC slot conversion (verify)
- [x] TASK-03 — Disable destructive cron only (check)
- [x] TASK-04 — Standardize error codes and safe logging (check)
- [x] TASK-05 — Add normalized identity fields and compatibility utilities (check)
- [x] TASK-06 — Create ContactRegistry and update it on every write path (verify: all write paths covered)
- [x] TASK-07 — Add provider-neutral email notification adapter (verify)
- [x] TASK-08 — Preserve current login and role compatibility for pilot (verify)
- [x] TASK-09 — Verify MongoDB version and select index strategy (skipped: fresh database, partial indexes defined in the model)
- [x] TASK-10 — Implement Release-1 CSRF protection for cookie endpoints
- [x] TASK-11 — Add Specialty model/service/API and `ClinicConfig.specialtyMode`
- [x] TASK-12 — Migrate doctors to one `specialtyId`
- [x] TASK-13 — Remove hard-coded specialty consumers
- [x] TASK-14 — Specialty admin CRUD and doctor suspension lifecycle
- [x] TASK-15 — Add roles (`admin`, `staff`, `patient`) and specialty scopes
- [x] TASK-16 — Add reusable role/scope middleware
- [x] TASK-17 — Admin creates staff directly (name, email, password)
- [x] TASK-18 — Admin password reset for staff and voluntary self password change
- [x] TASK-19 — Replace admin checks and user deletion with deactivation
- [x] TASK-20 — Derive doctor patients and scoped patient lists; retire `doctor.patients`
- [x] TASK-21 — Pilot refresh-session baseline and audit
- [x] TASK-22 — Create PatientProfile and migrate appointment ownership before status work
- [x] TASK-23 — Link profiles for all new online registrations and resolve booking owner
- [x] TASK-24 — Add appointment status, `occupiesSlot`, timestamps, follow-up refs, audits
- [x] TASK-25 — Replace slot indexes with equality partial unique indexes
- [x] TASK-26 — Implement secure barcode token and QR/Code128 images
- [x] TASK-27 — Implement status transitions, cancellation, and timezone no-show
- [ ] TASK-28 — Resolve/check-in endpoint and least-privilege projection
- [ ] TASK-29 — USB/manual scanner UI and optional camera flag
- [ ] TASK-30 — Print/reprint ticket and audit
- [ ] TASK-31 — Automatic confirmation and email delivery of the ticket (barcode)
- [ ] TASK-32 — Admin/staff add patients: walk-in creation, duplicate warning, immediate booking
- [ ] TASK-33 — In-person link workflow only
- [ ] TASK-34 — Atomic completion with optional follow-up booked by staff
- [ ] TASK-35 — Daily dashboards for staff and admin

## After pilot
- [ ] TASK-36 — Optional single-use printed claim code
- [ ] TASK-37 — Minimal waitlist, feature-flagged and last in walk-in scope
- [ ] TASK-38 — Administrative history and attendance/no-show reporting
- [ ] TASK-39 — Future appointment reassignment/cancellation exception workflow
- [ ] TASK-40 — Email verification, resend cooldown/rate limits, password/reset tokens for patients
- [ ] TASK-41 — Google verified-email login and provider-neutral AuthIdentity
- [ ] TASK-42 — Safe profile/password/email-change contracts
- [ ] TASK-43 — Ticket delivery status, automatic retry and delivery reporting
- [ ] TASK-44 — Admin analytics and remaining admin workspace
- [ ] TASK-45 — UI polish only
- [ ] TASK-46 — Refresh-token rotation, revocation, reuse detection, and session families