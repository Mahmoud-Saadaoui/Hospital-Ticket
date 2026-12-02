# Hospital Ticket App — Task index

One file per task in `tasks/`. Global rules: `tasks/_global.md`. Status: `PROGRESS.md`. Product and technical details: `PLAN.md`.

| ID | Title | Release | Size | Depends | File |
|---|---|---|---|---|---|
| TASK-00 | Test foundation | Release 1 | M | - | `tasks/TASK-00.md` |
| TASK-01 | Backup, migration/versioning, and duplicate report | Release 1 | M | 00 | `tasks/TASK-01.md` |
| TASK-02 | Centralize `Africa/Tunis` and local/UTC slot conversion | Release 1 | M | 00 | `tasks/TASK-02.md` |
| TASK-03 | Disable destructive cron only | Release 1 | S | 00 | `tasks/TASK-03.md` |
| TASK-04 | Standardize error codes and safe logging | Release 1 | S | 00 | `tasks/TASK-04.md` |
| TASK-05 | Add normalized identity fields and compatibility utilities | Release 1 | M | 00, 04 | `tasks/TASK-05.md` |
| TASK-06 | Create ContactRegistry and update it on every write path | Release 1 | L | 01, 05 | `tasks/TASK-06.md` |
| TASK-07 | Add provider-neutral email notification adapter | Release 1 | M | 00 | `tasks/TASK-07.md` |
| TASK-08 | Preserve current login and role compatibility for pilot | Release 1 | M | 05 | `tasks/TASK-08.md` |
| TASK-09 | Verify MongoDB version and select index strategy | Release 1 | S | 01 | `tasks/TASK-09.md` |
| TASK-10 | Implement Release-1 CSRF protection for cookie endpoints | Release 1 | M | 08 | `tasks/TASK-10.md` |
| TASK-11 | Add Specialty model/service/API and `ClinicConfig.specialtyMode` | Release 1 | M | 02 | `tasks/TASK-11.md` |
| TASK-12 | Migrate doctors to one `specialtyId` | Release 1 | M | 11 | `tasks/TASK-12.md` |
| TASK-13 | Remove hard-coded specialty consumers | Release 1 | M | 11, 12 | `tasks/TASK-13.md` |
| TASK-14 | Specialty admin CRUD and doctor suspension lifecycle | Release 1 | L | 07, 11, 12 | `tasks/TASK-14.md` |
| TASK-15 | Add roles (`admin`, `staff`, `patient`) and specialty scopes | Release 1 | M | 08, 11 | `tasks/TASK-15.md` |
| TASK-16 | Add reusable role/scope middleware | Release 1 | M | 15 | `tasks/TASK-16.md` |
| TASK-17 | Admin creates staff directly (name, email, password) | Release 1 | M | 06, 15, 16 | `tasks/TASK-17.md` |
| TASK-18 | Admin password reset for staff and voluntary self password change | Release 1 | S | 17 | `tasks/TASK-18.md` |
| TASK-19 | Replace admin checks and user deletion with deactivation | Release 1 | M | 15, 16 | `tasks/TASK-19.md` |
| TASK-20 | Derive doctor patients and scoped patient lists; retire `doctor.patients` | Release 1 | M | 16 | `tasks/TASK-20.md` |
| TASK-21 | Pilot refresh-session baseline and audit | Release 1 | M | 08, 10 | `tasks/TASK-21.md` |
| TASK-22 | Create PatientProfile and migrate appointment ownership before status work | Release 1 | L | 05, 08 | `tasks/TASK-22.md` |
| TASK-23 | Link profiles for all new online registrations and resolve booking owner | Release 1 | M | 22 | `tasks/TASK-23.md` |
| TASK-24 | Add appointment status, `occupiesSlot`, timestamps, follow-up refs, audits | Release 1 | L | 02, 22 | `tasks/TASK-24.md` |
| TASK-25 | Replace slot indexes with equality partial unique indexes | Release 1 | M | 09, 22, 24 | `tasks/TASK-25.md` |
| TASK-26 | Implement secure barcode token and QR/Code128 images | Release 1 | M | 24 | `tasks/TASK-26.md` |
| TASK-27 | Implement status transitions, cancellation, and timezone no-show | Release 1 | M | 02, 24 | `tasks/TASK-27.md` |
| TASK-28 | Resolve/check-in endpoint and least-privilege projection | Release 1 | L | 16, 24, 26 | `tasks/TASK-28.md` |
| TASK-29 | USB/manual scanner UI and optional camera flag | Release 1 | M | 28 | `tasks/TASK-29.md` |
| TASK-30 | Print/reprint ticket and audit | Release 1 | M | 28 | `tasks/TASK-30.md` |
| TASK-31 | Automatic confirmation and email delivery of the ticket (barcode) | Release 1 | M | 07, 24, 26 | `tasks/TASK-31.md` |
| TASK-32 | Admin/staff add patients: walk-in creation, duplicate warning, immediate booking | Release 1 | L | 16, 22, 31 | `tasks/TASK-32.md` |
| TASK-33 | In-person link workflow only | Release 1 | M | 16, 22 | `tasks/TASK-33.md` |
| TASK-34 | Atomic completion with optional follow-up booked by staff | Release 1 | L | 24, 26, 28, 31 | `tasks/TASK-34.md` |
| TASK-35 | Daily dashboards for staff and admin | Release 1 | L | 16, 20, 28, 29, 30, 31, 32, 33, 34 | `tasks/TASK-35.md` |
| TASK-36 | Optional single-use printed claim code | After pilot | M | 22, 33 | `tasks/TASK-36.md` |
| TASK-37 | Minimal waitlist, feature-flagged and last in walk-in scope | After pilot | M | 32, 35 | `tasks/TASK-37.md` |
| TASK-38 | Administrative history and attendance/no-show reporting | After pilot | M | 24, 27, 34, 35 | `tasks/TASK-38.md` |
| TASK-39 | Future appointment reassignment/cancellation exception workflow | After pilot | M | 14, 27, 38 | `tasks/TASK-39.md` |
| TASK-40 | Email verification, resend cooldown/rate limits, password/reset tokens for patients | After pilot | L | 07, 08, 18 | `tasks/TASK-40.md` |
| TASK-41 | Google verified-email login and provider-neutral AuthIdentity | After pilot | L | 06, 40 | `tasks/TASK-41.md` |
| TASK-42 | Safe profile/password/email-change contracts | After pilot | M | 06, 40, 41 | `tasks/TASK-42.md` |
| TASK-43 | Ticket delivery status, automatic retry and delivery reporting | After pilot | S | 07, 31 | `tasks/TASK-43.md` |
| TASK-44 | Admin analytics and remaining admin workspace | After pilot | M | 19, 20, 35 | `tasks/TASK-44.md` |
| TASK-45 | UI polish only | After pilot | M | 35 | `tasks/TASK-45.md` |
| TASK-46 | Refresh-token rotation, revocation, reuse detection, and session families | After pilot | L | 21, 40 | `tasks/TASK-46.md` |