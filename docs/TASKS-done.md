# Tasks done

Finished tasks from `docs/TASKS.md` go here, moved in the same commit that completes them. Each section keeps its original text with **Status:** `done`.

### L01: Staff cannot be assigned a specialty (specialty mode)
- **Status:** done · **Depends:** none
- **Cause:** `ClinicConfig.specialtyMode` defaults to `single`. `AdminStaffPage.jsx` hides the specialty selector and forces `specialtyIds:[]` in single mode. No page calls `useSetSpecialtyMode` (the API `PATCH /specialties/config/mode` exists). Meanwhile `specialtyService.create` allows a second active specialty while the mode stays `single`, so the state becomes inconsistent.
- **Decision:** derive the mode **automatically**. The clinic is in `multi` mode as soon as more than one specialty is active, and `single` otherwise. There is no manual switch and no inconsistent state. `ClinicConfig.specialtyMode` is kept as a computed cache, updated in the same transaction as specialty create, activate, and deactivate.
- **Files:** `backend/services/specialtyService.js`, `backend/controller/specialtyController.js`, `backend/routes/specialtyRoutes.js` (remove `PATCH /config/mode`), `backend/tests/task11.test.js`, `frontend/src/api/specialtiesApi.js`, `hooks/useSpecialties.js` (remove `useSetSpecialtyMode`), `pages/admin/AdminStaffPage.jsx`, locales.
- **Acceptance:** Creating or activating a second specialty switches to `multi`, and deactivating back to one switches to `single`. The staff form then shows the specialty multi-select (checkbox list, not a native `<select multiple>`). Creating staff in `multi` mode without a specialty returns `SCOPE_REQUIRED`. A test covers the transitions.

### L02: Missing translation keys and an i18n parity test
- **Status:** done · **Depends:** none
- **Cause:** `header.admin` (`AdminLayout.jsx:23`) and `staff.resetPassword` (`AdminStaffPage.jsx:188`) do not exist (nor does `staff.newPassword`, `AdminStaffPage.jsx:70`, found by the new test) in any locale, so the raw key is shown and the sidebar title overflows.
- **Files:** `frontend/src/locales/{fr,en,ar}.json`, new `frontend/src/test/i18nParity.test.js` (moved forward from T46).
- **Acceptance:** Both keys exist in the 3 locales. A test scans `src/**/*.jsx` for `t("…")` literal keys and fails if any is missing in fr, en, or ar, or if the locale key sets differ.

### L03: Admin forms use the design system and RTL layout
- **Status:** done · **Depends:** L01
- **Cause:** the staff and specialty forms use raw `<input>` and `<label>` elements, so they render unstyled and misaligned in Arabic (screenshots). Phone numbers render as `21627987081+` in RTL.
- **Files:** `frontend/src/pages/admin/AdminStaffPage.jsx`, `AdminSpecialtiesPage.jsx`, `components/doctors/DoctorTable.jsx`, `index.css`.
- **Acceptance:** Radix `TextField`/`Select`/`Checkbox` are used with a grid layout that stacks on mobile. Phones and emails are wrapped in `dir="ltr"`/`<bdi>`. The reset-password `window.prompt` is replaced by a dialog. The pages are checked in ar, fr, and en.
- **Notes:** no `Select` was needed: the staff specialty picker is a Radix `CheckboxGroup` (L01) and the specialty form only has text fields. Test: `frontend/src/test/l03AdminForms.test.jsx`.

### L04: Admin appointment list shows the right data
- **Status:** done · **Depends:** none
- **Cause:** `AdminAppointmentTable.jsx` shows the **doctor** under "full name", with no patient and no status. The specialty comes from the legacy English string `doctor.specialty` ("Children").
- **Files:** `backend/controller/appointmentController.js` (`getAllAppointment` projection: patient profile name, status, doctor, `specialtyId` populated), `frontend/src/components/appointments/AdminAppointmentTable.jsx`, locales.
- **Acceptance:** The columns are date and time (clinic timezone), patient, doctor, specialty (localized from `Specialty.name`), status badge, and code. An empty list shows the empty state, not an error. This is an interim fix: T06 and T08 replace the list with the workspace.
- **Notes:** the list query lives in `listAdminAppointments` (`backend/services/appointmentService.js`). `GET /appointment` now returns 200 with `[]` when the list is empty, not a 404. The specialty comes from `appointment.specialtyId`, or from the doctor's `specialtyId` when the appointment has none. Only names are returned, no contact data. Tests: `backend/tests/l04.test.js`, `frontend/src/test/l04AdminAppointments.test.jsx`. `tests/task08.test.js` was already failing before this change (T01).

### L05: Show the QR code on the patient ticket
- **Status:** done · **Depends:** none
- **Cause:** after booking, `AppointmentBookingForm.jsx` shows only the Code 128 image, although the QR is generated and emailed.
- **Files:** `frontend/src/components/appointments/AppointmentBookingForm.jsx`, `AppointmentCard.jsx`, `pages/patient/AppointmentDetailsPage.jsx`.
- **Acceptance:** The QR is shown large, with the Code 128 and the token text under it. The ticket view is the same on the booking confirmation and the details page.
- **Notes:** the patient list endpoint (`getPatientAppointments` in `backend/controller/appointmentController.js`) did not return `barcodeImages`, so the details page could not show a ticket image. It now selects `barcodeImage barcodeImages`. T14 can move this to on-demand images. The shared layout is `frontend/src/components/appointments/AppointmentTicket.jsx`. Tests: `backend/tests/l05.test.js`, `frontend/src/test/l05PatientTicket.test.jsx`. `tests/task08.test.js` was already failing (T01). `tests/task34.test.js` is flaky with or without this change (`Unable to acquire IX lock` in the in-memory replica set).

### L06: Real camera scanning (optional, behind the flag)
- **Status:** done · **Depends:** none
- **Cause:** the "camera" button on `StaffScannerPage.jsx` only toggles a state. There is no camera implementation.
- **Files:** `frontend/src/components/scanner/CameraScanner.jsx`, `StaffScannerPage.jsx`, locales. Use the native `BarcodeDetector` API where available. A fallback library (`@zxing/browser`) requires a justification in the commit.
- **Acceptance:** With `VITE_CAMERA_SCANNER=true`, the webcam reads a QR or Code 128 and fills the same resolve flow. Permission denial shows a translated message. The camera stops when leaving the page. Note: camera access works on `localhost` and on HTTPS only, so a phone on the LAN needs HTTPS.
- **Notes:** native `BarcodeDetector` only, no new dependency. It is available in Chrome/Edge on Android, macOS and ChromeOS, but not in Firefox, and not in desktop Chrome on Linux or Windows. There the page shows a translated "not supported" message and the manual field and USB scanner keep working. If desktop webcams on Linux/Windows must work, add `@zxing/browser` as a fallback in a later task. A detected code fills the barcode field and runs the same `resolveScan` call. The same code is ignored for 3 s so it is not resolved repeatedly. The stream stops on unmount and when switching back to manual entry. Tests: `frontend/src/test/l06CameraScanner.test.jsx`. `tests/task08.test.js` was already failing (T01).

### L07: Clearer scan result card
- **Status:** done · **Depends:** none
- **Cause:** the scan card (`StaffScannerPage.jsx`) shows only the patient, doctor, and status. Staff cannot see the date and time, so they do not know why "check-in" fails on another day. The backend already returns `appointmentDate`, the masked phone, and the specialty.
- **Files:** `frontend/src/pages/StaffScannerPage.jsx`, locales.
- **Acceptance:** The card shows the date and time (clinic timezone), specialty, masked phone, and a colored status badge. If the appointment is not today, "check-in" is replaced by an explicit message ("Rendez-vous prévu le …"). After a successful scan the input is cleared and refocused, ready for the next patient. Unknown code shows "ticket introuvable".
- **Notes:** the backend returns the specialty as an id, so the page resolves its name with `useSpecialties` (all specialties, including inactive). "Today" is compared in the clinic timezone (`getClinicDateKey`), matching the backend `CHECK_IN_NOT_ALLOWED` rule. The scanned code is kept apart from the input, so check-in still sends it after the field is cleared. `APPOINTMENT_NOT_FOUND` and `INVALID_BARCODE` on resolve show `scanner.notFound`. Status colors moved to `frontend/src/utils/appointmentStatus.js` (shared with `AdminAppointmentTable.jsx`). Card layout in `index.css` uses logical properties. Tests: `frontend/src/test/l07ScanResultCard.test.jsx`, and the L06 test now expects an empty input after a scan. Backend failures (`task08`, `task34`, and others that vary between runs) were already there (T01).

### T01: Green test suite and pilot auth defaults
- **Status:** done · **Depends:** none
- **Goal:** Make the full backend suite pass and remove the contradiction between `User.emailVerified` (default `false`) and `register` (hard-codes `true`).
- **Files:** `backend/tests/task08.test.js`, `backend/controller/authcontroller.js`, `backend/models/User.js`.
- **Acceptance:** Default `emailVerified:false` is kept. `register` still sets `true` until T35, with a `// T35` comment. The test asserts the real contract. `npm test` gives 0 failures in backend and frontend.
- **Notes:** `task08` now asserts the model default (`false`) and adds a `register` test (`true`, marked `// T35` in the controller). Three flaky causes fixed outside the Files list because the acceptance needs 0 failures: `tests/setup.js` raises `maxTransactionLockRequestTimeoutMillis` (LockTimeout with 34 parallel mongods) and awaits `Model.init()` before tests ("catalog changes" errors); `services/patientLinkService.js` ran two reads in parallel on one transaction session (`Promise.all`), now sequential. Backend has no `lint` script.

### T02: Booking works for any patient profile and counts only active appointments
- **Status:** done · **Depends:** T01
- **Goal:** `POST /appointment/new` must work for staff or admin booking a walk-in profile (no `userId`). The duplicate rule and capacity must use `patientProfileId` and occupying statuses only.
- **Files:** `backend/controller/appointmentController.js`, `backend/services/patientProfileService.js`, new `backend/services/bookingService.js` (move the logic out of the controller), tests.
- **Acceptance:** Staff booking for a profile without `userId` returns 201 (today it returns 401). The ticket email goes to the user email, or else to the profile email, or is skipped. The per-day duplicate check filters on `patientProfileId` + `doctorId` + `clinicLocalDateKey` + `occupiesSlot:true`. Cancelled and no-show appointments do not count toward capacity. The duplicate `barcodeImages` key is removed. Patients cannot pass `patientProfileId`. Staff can book only doctors in scope (`DOCTOR_OUT_OF_SCOPE`).
- **Notes:** the logic now lives in `backend/services/bookingService.js` (`bookAppointment`); the controller only maps `BookingError` to `fail(...)`. Staff/admin take precedence over a co-held patient role in `resolveBookingPatientProfile`. A patient sending `patientProfileId` gets 403 `PATIENT_PROFILE_NOT_ALLOWED` (new code). Staff without a profile id gets 404 `PATIENT_NOT_FOUND`. Capacity and the duplicate rule both use `doctorId` + `clinicLocalDateKey` + `occupiesSlot:true`; a duplicate-key race on the patient index maps to `PATIENT_ALREADY_HAS_TICKET`, on the slot index to `APPOINTMENT_BOOKED`. `patient` is `null` for profiles without an account. New frontend keys: `DOCTOR_OUT_OF_SCOPE`, `PATIENT_NOT_FOUND`, `PATIENT_PROFILE_NOT_ALLOWED` (fr/en/ar). The walk-in controller still has its own create path (T10). Tests: `backend/tests/t02.test.js`.

### T03: Atomic status transitions and a real cancel endpoint
- **Status:** done · **Depends:** T01
- **Goal:** Every transition is a conditional atomic update, with its audit written in the same transaction. Add cancellation with a cutoff and staff scope.
- **Files:** `backend/services/appointmentService.js`, `backend/controller/appointmentController.js`, `backend/routes/appointmentRoutes.js`, `backend/models/ClinicConfig.js` (`cancellationCutoffHours`, default 24), tests, frontend `api/appointmentsApi.js`, `hooks/useAppointments.js`.
- **Acceptance:** `transitionAppointmentStatus` uses `findOneAndUpdate({_id, status: from})` plus an audit in one `withTransaction`. Two concurrent cancels produce exactly one audit. New `POST /appointment/:id/cancel {reason?}`: the owner can cancel only before the cutoff (`CANCELLATION_CUTOFF_PASSED`), staff within scope, admin always. `DELETE /appointment/:id` delegates to it. Staff out of scope get `WRONG_DEPARTMENT`.
- **Notes:** `transitionAppointmentStatus` runs in `session.withTransaction`: it reads the current status, does `findOneAndUpdate({_id, status: from})`, and writes the audit with the same session; a lost race or a forbidden transition throws `INVALID_STATUS_TRANSITION` (409), and a failed audit rolls back the status. New `cancelAppointment` service: admin always; staff in scope always (even after the cutoff); the owner (`patient` or `patientProfileId.userId`) only while `appointmentDateUtc − now ≥ cancellationCutoffHours` (default 24), else 409 `CANCELLATION_CUTOFF_PASSED` (new code, fr/en/ar); staff out of scope get 403 `WRONG_DEPARTMENT`; other users 403 `CANNOT_CANCEL_APPOINTMENT`. `reason` is optional, trimmed, max 500 chars; a non-string gives 400 `VALIDATION_ERROR`. `POST /:id/cancel` and `DELETE /:id` use the same handler, restricted to `admin`, `staff`, `patient`. Outside the Files list: `backend/services/scanService.js` check-in now goes through `transitionAppointmentStatus` (source `scan`) so its audit is transactional too. Frontend `cancelAppointment` now POSTs to `/cancel` (accepts an id or `{appointmentId, reason}`). Tests: `backend/tests/t03.test.js`, `frontend/src/test/t03CancelApi.test.js`.

### T04: Schedule the no-show job
- **Status:** done · **Depends:** T03
- **Goal:** No-show marking actually runs, after a grace period, in the clinic timezone.
- **Files:** new `backend/jobs/index.js`, `backend/jobs/noShowJob.js` (move `markEligibleNoShow` from `config/cronJobs.js`, delete the dead `cleanupAppointments`), `backend/server.js`, `ClinicConfig.noShowGraceMinutes` (default 60), tests.
- **Acceptance:** Jobs start only when `RUN_JOBS=true`. The job runs every 15 min using node-cron with the clinic timezone. It marks `booked` appointments with `start + grace < now`. It is idempotent, so a second run updates 0. The audit source is `cron`. Test-only: the job function can be called with an injected `now`.
- **Notes:** `backend/jobs/noShowJob.js` exports `markEligibleNoShow({now})`: it reads `ClinicConfig.noShowGraceMinutes` (new field, default 60, min 0) and marks `booked` appointments with `appointmentDateUtc < now − grace` through `transitionAppointmentStatus` (source `cron`); a lost race (`INVALID_STATUS_TRANSITION`) is skipped. `backend/jobs/index.js` `startJobs({env, cron})` schedules it on `*/15 * * * *` with `timezone: CLINIC_TIMEZONE` only when `RUN_JOBS === "true"`; failures are logged with `safeErrorMetadata`. `server.js` calls `startJobs()` once the DB is open. Deleted `backend/config/cronJobs.js` (and the dead `cleanupAppointments` with its test `tests/task03.test.js`); `tests/task27.test.js` now imports from `jobs/noShowJob`. No new dependency (`node-cron` was already installed). Tests: `backend/tests/t04.test.js`.
