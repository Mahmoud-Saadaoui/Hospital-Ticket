# Tasks (v2)

Source plan: `docs/PLAN.md`. These IDs (`T01`…) replace the old `TASK-xx` IDs in `opencode/`.

Rules:
- Work in ID order. A dependency always points to an earlier ID. If a dependency is not `done`, stop.
- One task means one commit. The commit message starts with the ID, for example `T03: atomic status transitions`.
- Each task is done when its acceptance criteria pass as automated tests, the full backend and frontend suites are green, `npm run lint` and `npm run build` are clean, UI strings exist in fr/en/ar, and new pages are checked in Arabic RTL.
- Every new API error has an UPPER_SNAKE `code`, a frontend `ERROR_CODE_KEYS` entry, and fr/en/ar strings.
- Update the **Status** field in this file in the same commit (`todo` → `done`).
- After finishing a task and committing it, move its section to `docs/TASKS-done.md` **in the same commit** (and update its row in the Index).

Status values: `todo`, `partial` (code exists but is incomplete or wrong; see the audit in `docs/archive/AUDIT-2026-12-05.md` §3.2), `done`.

## Index

| ID | Title | Status | Depends |
|---|---|---|---|
| L01 | Staff cannot be assigned a specialty (specialty mode) | todo | none |
| L02 | Missing translation keys and an i18n parity test | todo | none |
| L03 | Admin forms use the design system and RTL layout | todo | L01 |
| L04 | Admin appointment list shows the right data | todo | none |
| L05 | Show the QR code on the patient ticket | todo | none |
| L06 | Real camera scanning (optional, behind the flag) | todo | none |
| L07 | Clearer scan result card | todo | none |
| T01 | Green test suite and pilot auth defaults | partial | none |
| T02 | Booking works for any patient profile and counts only active appointments | partial | T01 |
| T03 | Atomic status transitions and a real cancel endpoint | partial | T01 |
| T04 | Schedule the no-show job | partial | T03 |
| T05 | Completion and follow-up API | partial | T02, T03 |
| T06 | Workspace API (staff and admin lists) | partial | T02 |
| T07 | Patient "my appointments" | partial | T02 |
| T08 | Staff dashboard | partial | T03, T06 |
| T09 | Complete and follow-up UI | partial | T05, T08 |
| T10 | Walk-in reuses existing patients | partial | T02, T06 |
| T11 | Remove the in-person link workflow | todo | T10 |
| T12 | Safe public doctor projection | partial | T01 |
| T13 | Own-profile endpoint fix and photo removal | partial | T01 |
| T14 | Single source of truth for Appointment fields; barcode images on demand | todo | T02, T05, T07, T10 |
| T15 | Remove legacy user, doctor, and utility code | todo | T12, T13 |
| T16 | Validated configuration and production defaults | todo | T01 |
| T17 | Login and registration hardening | todo | T16 |
| T18 | Staff and admin log in with a username | todo | T15, T17 |
| T19 | Staff cannot change their own password | todo | T18 |
| T20 | Multiple admins and last-admin guard | todo | T18 |
| T21 | "All specialties" staff (reception) | todo | T18 |
| T22 | Refresh-token rotation and reuse detection | todo | T16 |
| T23 | Admin audit log | todo | T20 |
| T24 | Install-time timezone and public clinic endpoint | todo | T16 |
| T25 | Setup command | todo | T20, T24 |
| T26 | Clinic settings API | todo | T24 |
| T27 | Admin settings UI and branding | todo | T26 |
| T28 | Clinic weekly hours and closures | todo | T24 |
| T29 | Admin UI for clinic hours and closures | todo | T28 |
| T30 | Doctor weekly schedule and absences | todo | T28 |
| T31 | Admin UI for doctor schedule and absences | todo | T30 |
| T32 | Availability service and endpoint | todo | T30 |
| T33 | Every booking path enforces availability without double booking | todo | T14, T32 |
| T34 | Availability-driven booking UI | todo | T33 |
| T35 | Email verification | todo | T17, T27 |
| T36 | Forgot and reset password (patients and admins) | todo | T35 |
| T37 | Google login | todo | T35 |
| T38 | Cancellation emails | todo | T03, T27 |
| T39 | Day-before reminder job | todo | T04, T38 |
| T40 | Simple delivery retry and failure view | todo | T39 |
| T41 | Schedule-conflict resolution UI | todo | T08, T31, T38 |
| T42 | Consent and privacy policy | todo | T26, T35 |
| T43 | Data export and account deletion (anonymization) | todo | T42 |
| T44 | Retention job | todo | T04, T43 |
| T45 | Admin overview and setup checklist | todo | T08, T25, T27, T31 |
| T46 | i18n parity, RTL pass, bundle split | todo | T45 |
| T47 | Structured logging | todo | T16 |
| T48 | Migrations runner | todo | T16 |
| T49 | Containers and reference deployment | deferred | T16, T48 |
| T50 | Backup, restore, update scripts, and the operations guide | todo | T49 |
| T51 | Continuous integration | todo | T49 |
| T52 | End-to-end smoke test | todo | T09, T18, T34, T35, T49 |
| T53 | Onboarding guide, versioning, changelog | todo | T50 |
| T54 | Security review pass before the first sale | todo | T01 to T53 |

---

## Phase 0: Fixes from the product owner's localhost test (December 5, 2026). Run these before T01.

### L01: Staff cannot be assigned a specialty (specialty mode)
- **Status:** todo · **Depends:** none
- **Cause:** `ClinicConfig.specialtyMode` defaults to `single`. `AdminStaffPage.jsx` hides the specialty selector and forces `specialtyIds:[]` in single mode. No page calls `useSetSpecialtyMode` (the API `PATCH /specialties/config/mode` exists). Meanwhile `specialtyService.create` allows a second active specialty while the mode stays `single`, so the state becomes inconsistent.
- **Decision:** derive the mode **automatically**. The clinic is in `multi` mode as soon as more than one specialty is active, and `single` otherwise. There is no manual switch and no inconsistent state. `ClinicConfig.specialtyMode` is kept as a computed cache, updated in the same transaction as specialty create, activate, and deactivate.
- **Files:** `backend/services/specialtyService.js`, `backend/controller/specialtyController.js`, `backend/routes/specialtyRoutes.js` (remove `PATCH /config/mode`), `backend/tests/task11.test.js`, `frontend/src/api/specialtiesApi.js`, `hooks/useSpecialties.js` (remove `useSetSpecialtyMode`), `pages/admin/AdminStaffPage.jsx`, locales.
- **Acceptance:** Creating or activating a second specialty switches to `multi`, and deactivating back to one switches to `single`. The staff form then shows the specialty multi-select (checkbox list, not a native `<select multiple>`). Creating staff in `multi` mode without a specialty returns `SCOPE_REQUIRED`. A test covers the transitions.

### L02: Missing translation keys and an i18n parity test
- **Status:** todo · **Depends:** none
- **Cause:** `header.admin` (`AdminLayout.jsx:23`) and `staff.resetPassword` (`AdminStaffPage.jsx:188`) do not exist in any locale, so the raw key is shown and the sidebar title overflows.
- **Files:** `frontend/src/locales/{fr,en,ar}.json`, new `frontend/src/test/i18nParity.test.js` (moved forward from T46).
- **Acceptance:** Both keys exist in the 3 locales. A test scans `src/**/*.jsx` for `t("…")` literal keys and fails if any is missing in fr, en, or ar, or if the locale key sets differ.

### L03: Admin forms use the design system and RTL layout
- **Status:** todo · **Depends:** L01
- **Cause:** the staff and specialty forms use raw `<input>` and `<label>` elements, so they render unstyled and misaligned in Arabic (screenshots). Phone numbers render as `21627987081+` in RTL.
- **Files:** `frontend/src/pages/admin/AdminStaffPage.jsx`, `AdminSpecialtiesPage.jsx`, `components/doctors/DoctorTable.jsx`, `index.css`.
- **Acceptance:** Radix `TextField`/`Select`/`Checkbox` are used with a grid layout that stacks on mobile. Phones and emails are wrapped in `dir="ltr"`/`<bdi>`. The reset-password `window.prompt` is replaced by a dialog. The pages are checked in ar, fr, and en.

### L04: Admin appointment list shows the right data
- **Status:** todo · **Depends:** none
- **Cause:** `AdminAppointmentTable.jsx` shows the **doctor** under "full name", with no patient and no status. The specialty comes from the legacy English string `doctor.specialty` ("Children").
- **Files:** `backend/controller/appointmentController.js` (`getAllAppointment` projection: patient profile name, status, doctor, `specialtyId` populated), `frontend/src/components/appointments/AdminAppointmentTable.jsx`, locales.
- **Acceptance:** The columns are date and time (clinic timezone), patient, doctor, specialty (localized from `Specialty.name`), status badge, and code. An empty list shows the empty state, not an error. This is an interim fix: T06 and T08 replace the list with the workspace.

### L05: Show the QR code on the patient ticket
- **Status:** todo · **Depends:** none
- **Cause:** after booking, `AppointmentBookingForm.jsx` shows only the Code 128 image, although the QR is generated and emailed.
- **Files:** `frontend/src/components/appointments/AppointmentBookingForm.jsx`, `AppointmentCard.jsx`, `pages/patient/AppointmentDetailsPage.jsx`.
- **Acceptance:** The QR is shown large, with the Code 128 and the token text under it. The ticket view is the same on the booking confirmation and the details page.

### L06: Real camera scanning (optional, behind the flag)
- **Status:** todo · **Depends:** none
- **Cause:** the "camera" button on `StaffScannerPage.jsx` only toggles a state. There is no camera implementation.
- **Files:** `frontend/src/components/scanner/CameraScanner.jsx`, `StaffScannerPage.jsx`, locales. Use the native `BarcodeDetector` API where available. A fallback library (`@zxing/browser`) requires a justification in the commit.
- **Acceptance:** With `VITE_CAMERA_SCANNER=true`, the webcam reads a QR or Code 128 and fills the same resolve flow. Permission denial shows a translated message. The camera stops when leaving the page. Note: camera access works on `localhost` and on HTTPS only, so a phone on the LAN needs HTTPS.

### L07: Clearer scan result card
- **Status:** todo · **Depends:** none
- **Cause:** the scan card (`StaffScannerPage.jsx`) shows only the patient, doctor, and status. Staff cannot see the date and time, so they do not know why "check-in" fails on another day. The backend already returns `appointmentDate`, the masked phone, and the specialty.
- **Files:** `frontend/src/pages/StaffScannerPage.jsx`, locales.
- **Acceptance:** The card shows the date and time (clinic timezone), specialty, masked phone, and a colored status badge. If the appointment is not today, "check-in" is replaced by an explicit message ("Rendez-vous prévu le …"). After a successful scan the input is cleared and refocused, ready for the next patient. Unknown code shows "ticket introuvable".

---

## Phase A: Finish partial work (first)

### T01: Green test suite and pilot auth defaults
- **Status:** partial · **Depends:** none
- **Goal:** Make the full backend suite pass and remove the contradiction between `User.emailVerified` (default `false`) and `register` (hard-codes `true`).
- **Files:** `backend/tests/task08.test.js`, `backend/controller/authcontroller.js`, `backend/models/User.js`.
- **Acceptance:** Default `emailVerified:false` is kept. `register` still sets `true` until T35, with a `// T35` comment. The test asserts the real contract. `npm test` gives 0 failures in backend and frontend.

### T02: Booking works for any patient profile and counts only active appointments
- **Status:** partial · **Depends:** T01
- **Goal:** `POST /appointment/new` must work for staff or admin booking a walk-in profile (no `userId`). The duplicate rule and capacity must use `patientProfileId` and occupying statuses only.
- **Files:** `backend/controller/appointmentController.js`, `backend/services/patientProfileService.js`, new `backend/services/bookingService.js` (move the logic out of the controller), tests.
- **Acceptance:** Staff booking for a profile without `userId` returns 201 (today it returns 401). The ticket email goes to the user email, or else to the profile email, or is skipped. The per-day duplicate check filters on `patientProfileId` + `doctorId` + `clinicLocalDateKey` + `occupiesSlot:true`. Cancelled and no-show appointments do not count toward capacity. The duplicate `barcodeImages` key is removed. Patients cannot pass `patientProfileId`. Staff can book only doctors in scope (`DOCTOR_OUT_OF_SCOPE`).

### T03: Atomic status transitions and a real cancel endpoint
- **Status:** partial · **Depends:** T01
- **Goal:** Every transition is a conditional atomic update, with its audit written in the same transaction. Add cancellation with a cutoff and staff scope.
- **Files:** `backend/services/appointmentService.js`, `backend/controller/appointmentController.js`, `backend/routes/appointmentRoutes.js`, `backend/models/ClinicConfig.js` (`cancellationCutoffHours`, default 24), tests, frontend `api/appointmentsApi.js`, `hooks/useAppointments.js`.
- **Acceptance:** `transitionAppointmentStatus` uses `findOneAndUpdate({_id, status: from})` plus an audit in one `withTransaction`. Two concurrent cancels produce exactly one audit. New `POST /appointment/:id/cancel {reason?}`: the owner can cancel only before the cutoff (`CANCELLATION_CUTOFF_PASSED`), staff within scope, admin always. `DELETE /appointment/:id` delegates to it. Staff out of scope get `WRONG_DEPARTMENT`.

### T04: Schedule the no-show job
- **Status:** partial · **Depends:** T03
- **Goal:** No-show marking actually runs, after a grace period, in the clinic timezone.
- **Files:** new `backend/jobs/index.js`, `backend/jobs/noShowJob.js` (move `markEligibleNoShow` from `config/cronJobs.js`, delete the dead `cleanupAppointments`), `backend/server.js`, `ClinicConfig.noShowGraceMinutes` (default 60), tests.
- **Acceptance:** Jobs start only when `RUN_JOBS=true`. The job runs every 15 min using node-cron with the clinic timezone. It marks `booked` appointments with `start + grace < now`. It is idempotent, so a second run updates 0. The audit source is `cron`. Test-only: the job function can be called with an injected `now`.

### T05: Completion and follow-up API
- **Status:** partial · **Depends:** T02, T03
- **Goal:** Expose `completionService`, scope-checked on the appointment being completed.
- **Files:** `backend/services/completionService.js`, new `backend/controller/completionController.js`, `backend/routes/appointmentRoutes.js`, `backend/tests/task34.test.js` → `tests/completion.test.js`.
- **Acceptance:** `POST /appointment/:id/complete {followUp?:{doctorId,date}}` is for admin and staff in scope. Staff out of scope for the appointment get `WRONG_DEPARTMENT`. The follow-up date must be in the future (`APPOINTMENT_DATE_IN_PAST`). The follow-up email goes to the user email, or else the profile email. A follow-up slot race returns `FOLLOW_UP_SLOT_BOOKED` and the original stays `checked_in`.

### T06: Workspace API (staff and admin lists)
- **Status:** partial · **Depends:** T02
- **Goal:** A scoped, paginated list and search of appointments for dashboards.
- **Files:** `backend/routes/appointmentRoutes.js`, new `backend/controller/workspaceController.js`, `backend/services/workspaceService.js`, tests.
- **Acceptance:** `GET /appointment/workspace?date=&status=&specialtyId=&doctorId=&q=&page=&limit=` returns `{items, counts by status, pagination}`. Staff see only their scope, and the admin sees everything. `q` matches the patient name, phone, or barcode token. An empty result is 200 with `[]` (today `GET /appointment/` returns 404). The projection has no unnecessary PII (masked phone for staff). `GET /appointment/` is kept as an admin alias of the workspace.

### T07: Patient "my appointments"
- **Status:** partial · **Depends:** T02
- **Goal:** Patients see all of their appointments with status, including ones booked by staff for their profile.
- **Files:** `backend/routes/appointmentRoutes.js` (`GET /appointment/mine`), controller, `frontend/src/api/appointmentsApi.js`, `hooks/useAppointments.js`, `pages/patient/AppointmentsPage.jsx`, `AppointmentDetailsPage.jsx`, `components/appointments/AppointmentCard.jsx`, locales.
- **Acceptance:** The query is by `patientProfileId` of the current user. Upcoming and past appointments are separated. The status badge is shown. The cancel button appears only before the cutoff (uses T03). The ticket QR is visible. The old `GET /appointment/:id` (user-id lookup) is removed and the frontend no longer calls it.

### T08: Staff dashboard
- **Status:** partial · **Depends:** T03, T06
- **Goal:** A real working dashboard for staff and admin.
- **Files:** `frontend/src/pages/StaffDashboardPage.jsx`, new `components/workspace/*`, `api/`, `hooks/useWorkspace.js`, `pages/admin/AdminAppointmentsPage.jsx` (reuse the same components), locales.
- **Acceptance:** A date picker (default today) shows counts by status and a list filtered by status, doctor, and specialty, with search. Row actions: check-in, cancel (with reason), print, resend ticket. Links lead to the scanner and walk-in pages. The specialty filter is hidden in `single` mode. The page works in RTL.

### T09: Complete and follow-up UI
- **Status:** partial · **Depends:** T05, T08
- **Goal:** Staff complete a visit and book the follow-up in one dialog, from the dashboard row or the scan result.
- **Files:** `frontend/src/components/workspace/CompleteDialog.jsx`, `api/`, `hooks/`, `StaffScannerPage.jsx`, locales.
- **Acceptance:** The dialog has "Complete" plus an optional "Book follow-up" (doctor in scope, date, slot). After success it shows the follow-up ticket with print and resend buttons. Errors are translated. Until T34 delivers availability, slots come from the existing generator.

### T10: Walk-in reuses existing patients
- **Status:** partial · **Depends:** T02, T06
- **Goal:** Avoid duplicate profiles. Staff search first, then book for an existing profile or create a new one.
- **Files:** `backend/routes/userRoutes.js` (`GET /users/patient-profiles?q=`), `backend/services/patientProfileService.js`, `backend/controller/walkInController.js`, `frontend/src/pages/WalkInPage.jsx`, `api/walkInApi.js`, `hooks/useWalkIn.js`, locales.
- **Acceptance:** Search (name or phone, scoped to profiles the staff member has seen in scope, or all for admin) returns at most 20 results. `POST /appointment/walk-ins` accepts either `{patientProfileId}` or new patient fields. `POST /users/patient-profiles/check-duplicates` warns **before** creation, and the UI asks for confirmation. Past dates are rejected (`APPOINTMENT_DATE_IN_PAST`). Booking reuses `bookingService` (T02).

### T11: Remove the in-person link workflow
- **Status:** todo · **Depends:** T10
- **Goal:** Delete the old TASK-33 code, which does not work and is no longer planned (PLAN §2.3).
- **Files:** delete `backend/controller/patientLinkController.js`, `services/patientLinkService.js`, `models/IdentityLinkAudit.js`, `tests/task33.test.js`, the route in `userRoutes.js`, `frontend/src/pages/PatientProfileLinkPage.jsx`, `hooks/usePatientProfileLink.js`, the link functions in `api/patientProfilesApi.js`, the route in `routes.jsx`, and the locale keys.
- **Acceptance:** No references remain (`grep -ri "link-user\|PatientProfileLink\|IdentityLinkAudit"` is empty). Suites are green.

### T12: Safe public doctor projection
- **Status:** partial · **Depends:** T01
- **Goal:** Public endpoints must not expose doctor contacts or patient lists. Remove `Doctor.patients`.
- **Files:** `backend/models/Doctor.js`, `backend/controller/doctorController.js`, `backend/routes/doctorRoutes.js`, `backend/services/doctorService.js`, tests, `frontend/src/api/doctorsApi.js`, `hooks/useDoctors.js`, doctor pages.
- **Acceptance:** New public `GET /doctor?specialtyId=&page=` and `GET /doctor/:id` return only `id, fullName, specialty {id,name}, bio, profilePhoto.url, status`. `/doctor/getSpecialties` and `/doctor/specialty/:specialty` are removed and the frontend is migrated. The `patients` field is removed. Doctor `email` and `phone` become optional (unique when present, through ContactRegistry). A test asserts no `email`, `phone`, or `patients` in public responses.

### T13: Own-profile endpoint fix and photo removal
- **Status:** partial · **Depends:** T01
- **Goal:** Replace the broken `PUT /users/:id` (it always returns 403 because of the ObjectId vs string comparison) with `GET/PATCH /users/me`, which edits only name and phone. Remove patient photo upload (data minimization).
- **Files:** `backend/routes/userRoutes.js`, `backend/controller/userController.js`, tests, `frontend/src/pages/Profile.jsx`, `api/usersApi.js`, `hooks/useUsers.js`, locales.
- **Acceptance:** `PATCH /users/me {name?, phone?}` normalizes the phone, and any other field returns `VALIDATION_ERROR`. Passwords and emails are never changed here. `PUT /users/:id` and `/users/upload-user-image` are removed. The profile page has no photo upload.

---

## Phase B: Cleanup before the first sale

### T14: Single source of truth for Appointment fields; barcode images on demand
- **Status:** todo · **Depends:** T02, T05, T07, T10
- **Goal:** Remove the legacy duplicates, which the fresh DB makes possible: `barcode`, `legacyBarcode`, `barcodeImage`, `barcodeImages`, `doctor`, `patient`, `appointmentDate`, `confirmationState`, `rescheduledTo`.
- **Files:** `backend/models/Appointment.js`, every service, controller, and test that reads them, `middleware/generateBarcode.js` (fold into `bookingService`), `services/barcodeService.js`, new `GET /appointment/:id/ticket-image?format=qr|code128`, email templates (generate images at send time), frontend ticket components.
- **Acceptance:** The model keeps only the fields in PLAN §4.4. The ticket image endpoint is authorized for the owner, staff in scope, or admin, and is cacheable `private`. Emails still embed the QR and Code 128. Indexes: `barcodeToken` unique plus the two partial unique indexes plus `{clinicLocalDateKey,status,specialtyId}`. All tests are green.

### T15: Remove legacy user, doctor, and utility code
- **Status:** todo · **Depends:** T12, T13
- **Goal:** Delete compatibility code that no longer has a purpose.
- **Files:** `User` (`isAdmin`, `legacyIsAdmin`, `passwordResetCode/Expires/Verified`, `profilePhoto`), `scopeService.resolveUserRoles` (roles only), `authcontroller.userAuthData`, `frontend/src/utils/roles.js`, `backend/scripts/*` (all), `utils/specialties.js`, `utils/sendEmail.js`, `Doctor.specialty` string, `frontend/src/context/AuthContext.js` vs `.jsx` duplicate, every local `const fail =` (import from `utils/apiError`), `backend/README.md` (rewrite in UTF-8).
- **Acceptance:** `grep -rn "isAdmin\|legacyIsAdmin\|HOSP-\|passwordResetCode" backend/{models,services,controller,middleware} frontend/src` is empty. Tests and seeds rely only on `roles`.

### T16: Validated configuration and production defaults
- **Status:** todo · **Depends:** T01
- **Goal:** The app is configured entirely by env and fails fast when something is missing.
- **Files:** new `backend/config/env.js`, `config/allowedOrigins.js` (→ `APP_ORIGIN` list), `server.js` (`trust proxy`, `/health` live plus `/health/ready` with a DB ping), `authcontroller.js` and `csrfProtection.js` cookie options, `backend/.env.example`, `frontend/.env.example`.
- **Acceptance:** Missing required env makes the process exit with a clear message that does not print values. CORS allows only `APP_ORIGIN`. The refresh cookie is `HttpOnly; Secure (prod); SameSite=Lax; Path=/api/auth` (same-origin deployment). `/health/ready` returns 503 when the DB is down. `.env.example` lists every variable with comments.

---

## Phase C: Accounts and roles

### T17: Login and registration hardening
- **Status:** todo · **Depends:** T16
- **Goal:** Block operator injection, normalize identifiers, and apply one password policy.
- **Files:** `backend/controller/authcontroller.js`, new `backend/services/passwordPolicy.js` (used by register, reset, and admin set), `middleware/rateLimit.js` (key on IP + identifier), tests, `frontend/src/pages/Register.jsx`, locales.
- **Acceptance:** Non-string `email`, `identifier`, or `password` returns 400 `VALIDATION_ERROR`, and a test sends `{"$gt":""}`. Email is trimmed and lowercased before lookup. Policy: ≥ 10 characters, not all digits, not equal to the email or username (`WEAK_PASSWORD`). bcrypt cost is 12. The login rate limit is per IP and per identifier.

### T18: Staff and admin log in with a username
- **Status:** todo · **Depends:** T15, T17
- **Goal:** Decision D1.
- **Files:** `backend/models/User.js` (`username` unique lowercase sparse; `email` required only for patients), `services/staffService.js`, `controller/userController.js`, `controller/authcontroller.js` (`{identifier,password}`), tests, `frontend/src/pages/Login.jsx`, `pages/admin/AdminStaffPage.jsx`, `api/authApi.js`, locales.
- **Acceptance:** The admin creates staff with `{name, username, password, specialtyIds, email?}`. Usernames are 3–32 characters from `[a-z0-9._-]` (`USERNAME_EXISTS`, `INVALID_USERNAME`). Login uses username for staff and admin and email for patients. The single login field is labelled "Email or username". A patient cannot log in with a username and staff cannot log in with an email (generic `INVALID_CREDENTIALS`). The password is never returned or logged (test).

### T19: Staff cannot change their own password
- **Status:** todo · **Depends:** T18
- **Goal:** Decision D2.
- **Files:** `backend/routes/authRoutes.js` or `controller/authcontroller.js`, tests, `frontend/src/pages/Profile.jsx`, `hooks/usePassword.js`, locales.
- **Acceptance:** `POST /auth/password/change` by staff returns 403 `PASSWORD_MANAGED_BY_ADMIN`. Admins and patients can change it with the current password. The admin reset revokes the staff member's sessions (exists; add a test that the old refresh token fails). The profile page hides the password form for staff.

### T20: Multiple admins and last-admin guard
- **Status:** todo · **Depends:** T18
- **Goal:** Decision D3.
- **Files:** `backend/routes/userRoutes.js` (`/users/admins` CRUD, reset password, activate and deactivate), `services/adminService.js`, tests, `frontend/src/pages/admin/AdminAdminsPage.jsx`, admin nav, locales.
- **Acceptance:** Only admins manage admins. Deactivating or demoting the last active admin returns 409 `LAST_ADMIN`. An admin cannot deactivate themselves. A reset revokes sessions.

### T21: "All specialties" staff (reception)
- **Status:** todo · **Depends:** T18
- **Goal:** Decision D4.
- **Files:** `backend/models/User.js` (`allSpecialties`), `services/scopeService.js`, `services/staffService.js`, tests, `AdminStaffPage.jsx`, locales.
- **Acceptance:** In `multi` mode, staff with `allSpecialties:true` pass every scope check. `specialtyIds` is not required when the flag is set. The admin UI has a toggle. Scope tests cover both cases.

### T22: Refresh-token rotation and reuse detection
- **Status:** todo · **Depends:** T16
- **Goal:** Replace old TASK-46 with the proportionate version.
- **Files:** `backend/services/refreshSessionService.js`, `models/RefreshSession.js`, `controller/authcontroller.js`, tests.
- **Acceptance:** Each `/auth/refresh` issues a new token and revokes the old one (`replacedBy`). Presenting a revoked token revokes all of the user's sessions and returns 401. Expired sessions are removed by a TTL index.

### T23: Admin audit log
- **Status:** todo · **Depends:** T20
- **Goal:** Traceability for account, settings, and schedule changes.
- **Files:** new `backend/models/AdminAuditLog.js`, `services/auditService.js`, calls in staff, admin, doctor, specialty, and clinic services, `GET /users/audit?actor=&action=&from=&to=&page=`, tests, `frontend/src/pages/admin/AdminAuditPage.jsx`, locales.
- **Acceptance:** Create, update, activate, deactivate, password reset, doctor suspend, and specialty changes each write one entry with no password, token, or contact values. The list is admin-only and paginated.

---

## Phase D: Clinic configuration

### T24: Install-time timezone and public clinic endpoint
- **Status:** todo · **Depends:** T16
- **Goal:** Decision D8. Remove the hard-coded `Africa/Tunis`.
- **Files:** `backend/config/clinic.js` (constants → defaults only), new `backend/services/clinicConfigService.js` (cached getter), `utils/timezone.js` (takes a timezone argument), `models/ClinicConfig.js`, new `routes/clinicRoutes.js` with `GET /clinic/public`, `frontend/src/config/clinic.js`, `utils/date.js`, `utils/appointmentSlots.js`, new `hooks/useClinic.js`, tests.
- **Acceptance:** All date logic reads the timezone from ClinicConfig. A test with `America/New_York` (DST) passes for the day key and slot conversion. A timezone change is refused (`TIMEZONE_LOCKED`) once an appointment exists. The frontend formats every date in the clinic timezone, with a test using a browser timezone different from the clinic's.

### T25: Setup command
- **Status:** todo · **Depends:** T20, T24
- **Goal:** Onboard a new installation without editing the DB.
- **Files:** new `backend/scripts/setup.js`, `package.json` script `setup`, tests.
- **Acceptance:** `npm run setup -- --timezone --language --mode --clinic-name --admin-username --admin-name` prompts for the password (or reads `SETUP_ADMIN_PASSWORD`). It creates the ClinicConfig and the first admin. It is idempotent: rerunning does not duplicate the admin and reports the existing state. It sets `setupCompletedAt`.

### T26: Clinic settings API
- **Status:** todo · **Depends:** T24
- **Goal:** The admin edits the clinic name (fr/en/ar), logo, contact, default language, email sender name, cancellation cutoff, no-show grace, and reminder flag.
- **Files:** `backend/models/ClinicConfig.js`, `routes/clinicRoutes.js` (`GET/PATCH /clinic/settings`, `POST /clinic/logo`), `services/clinicConfigService.js`, tests.
- **Acceptance:** The settings are admin-only and validated (`VALIDATION_ERROR` per field). The logo goes to Cloudinary (image types only, ≤ 1 MB) and the previous logo is deleted. `GET /clinic/public` exposes only the public fields. The cache is invalidated on update.

### T27: Admin settings UI and branding
- **Status:** todo · **Depends:** T26
- **Goal:** The clinic identity is visible everywhere.
- **Files:** `frontend/src/pages/admin/AdminSettingsPage.jsx`, `components/Header.jsx`, `Footer.jsx`, `config/i18n.js` (default language from the clinic), `index.html` title handling, `backend/services/notifications/emailTemplates.js` (clinic name, logo, sender name), locales.
- **Acceptance:** The settings form exists with logo upload and preview. The header and footer show the clinic name and logo. The document title is the clinic name. New visitors get the clinic's default language. Emails show the clinic name and logo and use the sender name.

---

## Phase E: Schedules and availability (D7)

### T28: Clinic weekly hours and closures
- **Status:** todo · **Depends:** T24
- **Files:** `backend/models/ClinicConfig.js` (`weeklyHours`, `defaultSlotDurationMinutes`), new `models/ClinicClosure.js`, `routes/clinicRoutes.js` (`PUT /clinic/hours`, `GET/POST/DELETE /clinic/closures`), service, tests.
- **Acceptance:** Validation: `HH:mm`, open < close, durations from {10, 15, 20, 30, 45, 60}. Closures are clinic-local dates and unique. Each mutation returns `conflicts` (booked appointments now outside the hours). Changes are audited (T23).

### T29: Admin UI for clinic hours and closures
- **Status:** todo · **Depends:** T28
- **Files:** `frontend/src/pages/admin/AdminHoursPage.jsx`, `components/schedule/*`, `api/clinicApi.js`, `hooks/useClinic.js`, locales.
- **Acceptance:** A weekly grid has one row per weekday (closed toggle, open and close times) and a closure calendar with add and remove. Conflicts are listed after saving. The page works in RTL.

### T30: Doctor weekly schedule and absences
- **Status:** todo · **Depends:** T28
- **Files:** `backend/models/Doctor.js` (`weeklySchedule`, `slotDurationMinutes`), new `models/DoctorAbsence.js`, `routes/doctorRoutes.js` (`PUT /doctor/:id/schedule`, `GET/POST/DELETE /doctor/:id/absences`), service, tests.
- **Acceptance:** Intervals must fit inside the clinic hours for that weekday and must not overlap (`SCHEDULE_OUTSIDE_CLINIC_HOURS`, `SCHEDULE_OVERLAP`). Absences are date ranges with start ≤ end. Every mutation returns the affected booked appointments as `conflicts`. Admin only, audited.

### T31: Admin UI for doctor schedule and absences
- **Status:** todo · **Depends:** T30
- **Files:** `frontend/src/pages/admin/AdminDoctorSchedulePage.jsx`, `components/schedule/*`, `AdminDoctorsPage.jsx` (link), `api/doctorsApi.js`, `hooks/useDoctors.js`, locales.
- **Acceptance:** A per-weekday interval editor (add or remove interval), an optional slot-duration override, an absence list with add and remove, and conflicts shown after saving. The page works in RTL.

### T32: Availability service and endpoint
- **Status:** todo · **Depends:** T30
- **Goal:** One function computes free slots (PLAN §5).
- **Files:** new `backend/services/availabilityService.js`, `GET /doctor/:id/availability?from=&to=` (max 31 days), tests.
- **Acceptance:** It respects clinic hours, closures, doctor schedule, absences, duration override, past slots plus lead time, occupied slots (overlap aware), and suspended doctors or inactive specialties. The response is `{days:[{date, slots:[{start (ISO UTC), label (clinic-local HH:mm)}]}]}`. Table-driven tests include a DST timezone.

### T33: Every booking path enforces availability without double booking
- **Status:** todo · **Depends:** T14, T32
- **Files:** `backend/services/bookingService.js` (used by online, walk-in, and follow-up bookings), new `models/DoctorDayLock.js`, `Appointment.durationMinutes`, `utils/timezone.js` (`isValidClinicSlot` removed), tests.
- **Acceptance:** A slot not returned by availability is rejected (`SLOT_NOT_AVAILABLE`). The transaction uses `withTransaction` and bumps `DoctorDayLock` first. Concurrency tests: 20 parallel bookings for the same slot give exactly one 201. Parallel bookings with different durations produce no overlapping occupying appointments. The fixed cap of 16 is gone.

### T34: Availability-driven booking UI
- **Status:** todo · **Depends:** T33
- **Files:** `frontend/src/components/appointments/AppointmentBookingForm.jsx`, walk-in page, complete dialog (T09), `api/doctorsApi.js`, new `hooks/useAvailability.js`, delete the local slot generator `utils/appointmentSlots.js`, locales.
- **Acceptance:** Only days with free slots can be selected and only free slots are shown. On `SLOT_BOOKED` or `SLOT_NOT_AVAILABLE` the availability refreshes and a translated message appears. The same component serves patient, walk-in, and follow-up bookings.

---

## Phase F: Patient authentication (D6)

### T35: Email verification
- **Status:** todo · **Depends:** T17, T27
- **Files:** new `backend/models/AuthToken.js`, `services/authTokenService.js`, `controller/authcontroller.js` (`register` sets `emailVerified:false`; `POST /auth/email/verify`, `POST /auth/email/resend`), `bookingService` (requires verified email for patients: `EMAIL_NOT_VERIFIED`), email template, tests, `frontend/src/pages/VerifyEmailPage.jsx`, a banner in the patient area, locales.
- **Acceptance:** The token is hashed, single-use, valid 24 h, with a TTL index. Resend has a 60 s cooldown and 5 per day, with a generic response. A patient can log in unverified but cannot book. Admin-created staff and admins do not need verification.

### T36: Forgot and reset password (patients and admins)
- **Status:** todo · **Depends:** T35
- **Files:** `authTokenService`, `POST /auth/password/forgot`, `POST /auth/password/reset`, template, tests, `frontend/src/pages/ForgotPasswordPage.jsx`, `ResetPasswordPage.jsx`, locales.
- **Acceptance:** The response is always generic (no enumeration). The token is valid 1 h and single-use. A reset revokes all sessions. Staff accounts are excluded, since the admin resets them (the response stays generic). The password policy from T17 applies.

### T37: Google login
- **Status:** todo · **Depends:** T35
- **Files:** dependency `google-auth-library` (justified in the commit), new `models/AuthIdentity.js`, `POST /auth/google`, `User.passwordHash` optional for patients, `passwordService` (`PASSWORD_NOT_SET` path), tests with a mocked verifier, `frontend` Google Identity Services button on the Login and Register pages, CSP note, locales.
- **Acceptance:** Audience, issuer, and `email_verified` are checked. A new user becomes a verified patient with a profile and consent (T42 adds the consent check). An existing verified email gets the identity linked. An existing unverified email gets `ACCOUNT_LINK_REQUIRED`. Staff and admin accounts can never be logged into via Google.

---

## Phase G: Notifications

### T38: Cancellation emails
- **Status:** todo · **Depends:** T03, T27
- **Files:** `services/notifications/*` (new `appointment_cancelled` template), `appointmentService` cancel path, tests.
- **Acceptance:** When staff, admin, or a schedule-conflict cancellation cancels, the patient (user or profile email) gets a localized email with the reason category. A patient who cancels gets a confirmation. A send failure never rolls back the cancellation, and a `NotificationDelivery` row is recorded.

### T39: Day-before reminder job
- **Status:** todo · **Depends:** T04, T38
- **Files:** `backend/jobs/reminderJob.js`, `Appointment.reminderSentAt`, template, tests.
- **Acceptance:** It runs hourly. It selects `booked` appointments starting in 20–28 h with `reminderSentAt:null`, sends, and sets the field atomically before sending (no duplicates on concurrent runs). It respects `ClinicConfig.reminderEnabled`. It uses the patient locale, falling back to the clinic default.

### T40: Simple delivery retry and failure view
- **Status:** todo · **Depends:** T39
- **Files:** `jobs/emailRetryJob.js`, `NotificationDelivery` (attempts, `nextAttemptAt`), `GET /users/notifications/failed` (admin), small admin table, locales.
- **Acceptance:** Failed sends are retried 3 times with backoff (5 min, 30 min, 2 h). The admin sees the final failures with an appointment link and a resend button. Records older than 12 months are purged.

### T41: Schedule-conflict resolution UI
- **Status:** todo · **Depends:** T08, T31, T38
- **Files:** `GET /appointment/workspace?conflicts=true` (appointments outside the current rules), `POST /appointment/bulk-cancel {ids, reason}` (admin or staff in scope), `frontend` conflicts panel on the admin dashboard and on the schedule pages, locales.
- **Acceptance:** After an absence or closure is added, the affected appointments are listed. Bulk cancel transitions each one atomically and sends T38 emails. Partial failures are reported per item.

---

## Phase H: Personal data protection (D13)

### T42: Consent and privacy policy
- **Status:** todo · **Depends:** T26, T35
- **Files:** `ClinicConfig.privacyPolicy {fr,en,ar,version}`, `User.consent`, `register` and Google signup require `acceptPrivacy:true` (`CONSENT_REQUIRED`), the admin editor in settings, public `frontend/src/pages/PrivacyPage.jsx`, a checkbox on the Register page, footer link, locales.
- **Acceptance:** The consent version and timestamp are stored. Raising the policy version prompts logged-in patients to re-accept before booking. A default template text ships for fr/en/ar.

### T43: Data export and account deletion (anonymization)
- **Status:** todo · **Depends:** T42
- **Files:** new `services/privacyService.js`, `GET /users/me/export`, `DELETE /users/me` (password or Google re-auth), admin `POST /users/patient-profiles/:id/anonymize`, tests, profile page section, locales.
- **Acceptance:** The export includes the account, profile, appointments (dates, doctors, statuses), and consent, and nothing about other people. Deletion anonymizes the User and PatientProfile, removes AuthIdentity and AuthTokens, revokes sessions, cancels future appointments, and keeps past appointments linked to the anonymized profile. A test asserts that no original name, email, or phone remains in User, PatientProfile, ContactRegistry, or NotificationDelivery.

### T44: Retention job
- **Status:** todo · **Depends:** T04, T43
- **Files:** `jobs/retentionJob.js`, `ClinicConfig.retentionYears` (default 5, editable in settings), tests.
- **Acceptance:** Runs monthly. It anonymizes patient profiles (and their accounts) with no appointment and no login during `retentionYears`, and purges audit rows older than `retentionYears`. It is idempotent, and its summary is written to the admin audit log.

---

## Phase I: Admin experience

### T45: Admin overview and setup checklist
- **Status:** todo · **Depends:** T08, T25, T27, T31
- **Files:** `frontend/src/pages/admin/AdminDashboardPage.jsx`, `GET /appointment/workspace/overview` (today's counts per status and specialty, next 7 days load, 30-day no-show rate), locales.
- **Acceptance:** The overview is correct against seeded data (tests). The setup checklist (settings, logo, hours, specialties, doctors with a schedule, at least one staff account, privacy text) shows done or missing with links, and is hidden once everything is complete.

### T46: i18n parity, RTL pass, bundle split
- **Status:** todo · **Depends:** T45
- **Files:** `frontend/src/test/i18nParity.test.js`, `routes.jsx` (lazy-load the admin and staff areas), CSS fixes.
- **Acceptance:** A test fails when fr, en, and ar do not have identical key sets or when an `ERROR_CODE_KEYS` target is missing. The build has no chunk warning. A manual RTL checklist is recorded in the commit message.

---

## Phase J: Operations

### T47: Structured logging
- **Status:** todo · **Depends:** T16
- **Files:** `backend/middleware/requestLogger.js`, new `utils/logger.js` (JSON lines, no dependency), replace `console.*` in app code.
- **Acceptance:** Every request logs `{reqId, method, route, status, ms}`. `X-Request-Id` is propagated. A test captures logs during login, booking, and reset and asserts that no password, token, email, or phone appears.

### T48: Migrations runner
- **Status:** todo · **Depends:** T16
- **Files:** `backend/migrations/runner.js`, `migrations/0001-baseline-indexes.js`, `package.json` script `migrate`, tests.
- **Acceptance:** It records applied migrations in `schema_migrations`, is safe to rerun, runs in order, and exits non-zero on failure. `syncIndexes` lives in the baseline migration, not in app start.

### T49: Containers and reference deployment
- **Status:** deferred: the product owner builds Docker and docker-compose personally, after local testing and a deployment discussion. Do not implement without an explicit request. · **Depends:** T16, T48
- **Files:** `backend/Dockerfile`, `frontend/Dockerfile`, `deploy/docker-compose.yml`, `deploy/Caddyfile`, `deploy/.env.example`, `.dockerignore` files.
- **Acceptance:** `docker compose up` starts Caddy (HTTPS, `/` serves the frontend, `/api` proxies the backend, security headers and CSP), the backend (non-root user, healthcheck), and MongoDB as a single-node replica set with a volume. Images build reproducibly with `npm ci`.

### T50: Backup, restore, update scripts, and the operations guide
- **Status:** todo · **Depends:** T49
- **Files:** `deploy/backup.sh`, `deploy/restore.sh`, `deploy/update.sh`, `docs/OPERATIONS.md` (backup schedule, restore drill, update and rollback per PLAN §10, breach procedure, log access).
- **Acceptance:** A backup, restore into a fresh volume, and app boot are tested by a script in CI or documented with a recorded drill. `update.sh` runs backup, pull, migrate, restart, and a health check, and prints rollback instructions on failure.

### T51: Continuous integration
- **Status:** todo · **Depends:** T49
- **Files:** `.github/workflows/ci.yml`.
- **Acceptance:** On every push or PR: backend tests, frontend lint, test, and build, `npm audit --omit=dev --audit-level=high` for both, and docker build. A failure blocks the merge.

### T52: End-to-end smoke test
- **Status:** todo · **Depends:** T09, T18, T34, T35, T49
- **Files:** `e2e/` (Playwright, dev dependency justified), SMTP sink service in a compose override.
- **Acceptance:** One scenario runs green against the compose stack: register, verify, book, staff logs in by username, scan, complete with follow-up, and the patient sees the new ticket. It runs in CI on tags.

### T53: Onboarding guide, versioning, changelog
- **Status:** todo · **Depends:** T50
- **Files:** `docs/ONBOARDING.md` (PLAN §9 checklist in detail, DNS, SPF, DKIM, DMARC, Google OAuth client, Cloudinary), `CHANGELOG.md`, the version in `GET /api/health` and in the admin footer.
- **Acceptance:** Someone who is not the author can follow the guide and onboard a test clinic. The version shown matches the git tag.

### T54: Security review pass before the first sale
- **Status:** todo · **Depends:** T01 to T53
- **Files:** `backend/tests/authorizationMatrix.test.js`, fixes as found.
- **Acceptance:** A table-driven test calls every route as anonymous, patient, out-of-scope staff, in-scope staff, and admin, and asserts the PLAN §4.6 matrix. `npm audit` is clean (high or critical). Upload, rate-limit, cookie, and header settings are verified on the compose stack. The findings and their resolution are recorded in `docs/OPERATIONS.md`.
