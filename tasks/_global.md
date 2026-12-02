# Global rules (read before every task)

## Product flow this breakdown must deliver

1. A patient registers/logs in, books an appointment, and **receives the barcode (QR + Code 128) by email**; the barcode is also always visible in the app.
2. At the clinic the patient shows the barcode; **staff scan it and the appointment becomes `checked_in` (present)**.
3. The doctor consults (doctors are not system users; medical notes stay on paper). If a next visit is decided, **staff book the follow-up appointment**, and the patient receives a new barcode by the same process.
4. **Admin** (clinic owner: doctor or director) has full control: specialties, doctors, staff, patients, appointments. **Staff** have their own dashboard limited to their specialty (all appointments in a single-specialty clinic).
5. Admin creates a staff account directly (name, email, password); the staff member logs in immediately. No invitation, no forced password change, no manual database edit.

## Delivery rules

- Only `PLAN.md` and the files in `tasks/` describe the work. No task stores medical information. Every task is independently testable and committable.
- Task IDs are sequential execution IDs; dependencies point backward to an earlier task. Check `PROGRESS.md`: if a dependency is not done, stop and tell the user.
- Existing route prefixes remain `/auth`, `/users`, `/doctor`, and `/appointment`. New routes are added below those prefixes; existing endpoints are not renamed without a compatibility task.
- **Roles are `admin`, `staff`, `patient`.** A `staff` account has `specialtyIds[]`. Scope: multi-specialty clinic = assigned specialties only; single-specialty clinic (`ClinicConfig.specialtyMode = "single"`) = all appointments. There is no "main secretary" role.
- **Every task that changes UI ships its fr/en/ar translation keys in the same task and includes an Arabic RTL check.** TASK-45 is polish only.
- Existing users are grandfathered as `emailVerified:true` during the pilot migration. New-registration verification is post-pilot. Staff accounts created by the admin are created `emailVerified:true`.
- Patient phone duplicates are allowed with a staff warning. Strict email uniqueness covers online Users, Doctors, and Staff; strict phone uniqueness covers Doctors and Staff only.
- Booking uniqueness is one active appointment per `patientProfileId + doctorId + clinicLocalDateKey`. `occupiesSlot:true` is maintained transactionally for `booked`/`checked_in` and false for terminal statuses.
- Release 1 is the pilot path. Tasks marked **After pilot** are excluded from pilot acceptance.
- Ticket email delivery (TASK-31) is part of Release 1.
- No task removes a legacy read/write path until its replacement has passed migration and compatibility tests. Every phase includes backend tests, frontend lint/build, migration dry-run where applicable, and a deployable commit. Any new dependency must be justified and reviewed for license/security/support.

## Known pilot limitations (must stay explicit)

- (a) Accounts keep grandfathered email/password login until TASK-40; a mistyped patient email can misdirect a ticket (mitigation: barcode always visible in the app, staff can resend or print).
- (b) Staff passwords are chosen by the admin; staff are encouraged to change them voluntarily (TASK-18).
