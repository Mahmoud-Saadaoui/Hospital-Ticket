# Hospital Ticket App — Ordered Task Breakdown

Only `PLAN.md` and this file may be edited during planning. File paths below are implementation targets. No task stores medical information. Every task is independently testable and committable.

## Global delivery rules

- Task IDs are sequential execution IDs; dependencies always point backward to an earlier task.
- Existing route prefixes remain `/auth`, `/users`, `/doctor`, and `/appointment`. New routes are added below those prefixes; existing endpoints are not renamed without a compatibility task.
- **Every task that changes UI must ship its fr/en/ar translation keys in the same task and include an Arabic RTL check.** TASK-43 is polish only; it is not the first time translations or RTL are added.
- Existing users are grandfathered as `emailVerified:true` during the pilot migration so the current email/password login continues to work. New-registration verification is post-pilot.
- Patient phone duplicates are allowed with a staff warning. Strict email uniqueness covers online Users, Doctors, and Staff; strict phone uniqueness covers Doctors and Staff only.
- Booking uniqueness is one active appointment per `patientProfileId + doctorId + clinicLocalDateKey`. `occupiesSlot:true` is maintained transactionally for `booked`/`checked_in` and false for terminal statuses.
- Release 1 is the pilot path. Tasks marked **after pilot** are deliberately excluded from pilot acceptance.

## TASK-00 — Test foundation (Release 1, before all phases)
**Goal:** establish reliable backend and frontend testing before feature work.

- **Backend:** use Vitest (recommended for one fast JavaScript toolchain) with Supertest and `mongodb-memory-server` configured as a replica set. Transactions require a replica set; a standalone in-memory MongoDB is insufficient. Add test environment, database reset, auth fixtures, and HTTP helpers.
- **Frontend:** use Vitest, React Testing Library, jsdom, and shared i18n/router/query-client providers. Add an RTL/accessibility helper. Add Playwright later only if camera/thermal-print browser coverage cannot be covered otherwise.
- **Tests:** prove transaction commit/abort and fr/en/ar component rendering.
- **Size:** M.

## Phase 1 — Data integrity, timezone, migration, and pilot security (Release 1)

| ID | Goal | Backend files | Frontend files | Migration | Tests | Risks | Size |
|---|---|---|---|---|---|---|---|
| TASK-01 | Backup, migration/versioning, and duplicate report | `backend/migrations/*`, DB config, ops docs | none | Snapshot first; report normalized User/Doctor emails and phones, duplicate slots, specialties, orphans, legacy barcodes; no writes until approval | Idempotence, report fixtures, restore rehearsal | Hidden duplicates; restore failure | M |
| TASK-02 | Centralize `Africa/Tunis` and local/UTC slot conversion | `backend/config/clinic.js`, timezone utilities, appointment helpers | `frontend/src/config/clinic.js`, date/slot utilities; translations/RTL check if UI changes | Backfill `clinicLocalDateKey` only after conversion tests | 08:00/15:30/16:00, midnight, browser timezone differences | Ambiguous local input | M |
| TASK-03 | Disable destructive cron only | `backend/server.js`, `backend/config/cronJobs.js` | none | Disable deletion behavior; do not introduce no-show status yet | Scheduled cleanup never deletes appointments | Job remains registered | S |
| TASK-04 | Standardize error codes and safe logging | error handler, error utilities, touched controllers | `apiError.js`, fr/en/ar keys and RTL check if error UI changes | none | Stable envelope/code, redaction, translation parity | Existing fallback changes | S |
| TASK-05 | Add normalized identity fields and compatibility utilities | `User.js`, `Doctor.js`, phone/email utilities, identity service | none | Add nullable normalized fields; no strict registry indexes yet | Normalization and compatibility reads | Race before registry exists | M |
| TASK-06 | Create ContactRegistry and update it on every write path | `models/ContactRegistry.js`, contact service, `authcontroller.js`, `userController.js`, `doctorController.js`, staff controller/routes | API error keys/RTL check for contact conflicts | **After TASK-01 duplicate-report approval:** create registry records and unique indexes. Registry must be updated atomically on every existing/new write path: `POST /auth/register`; `PUT /users/:id` email/phone changes; staff creation; `POST /doctor/new`; `PUT /doctor/doctors/:id`. Email registry records cover online User, Doctor, Staff; phone records cover Doctor/Staff only. On changes, reserve the new key before releasing the old one; reject conflicts and handle E11000. Patient phone is excluded and may duplicate with a warning. | Race tests for all paths; specifically a User cannot change email to an existing Doctor/Staff email; create/update conflicts and rollback | Partial registry update; stale contact ownership | L |
| TASK-07 | Add provider-neutral email notification adapter | notification service, `NotificationDelivery`, fix `utils/sendEmail.js` | Notification states/keys/RTL check if surfaced | none | Adapter contract, localized template, explicit Tunis timezone, failure does not expose secrets | Provider configuration and PII | M |
| TASK-08 | Preserve current login and role compatibility for pilot | auth controller/service, JWT middleware, User model | `AuthContext.jsx`, existing auth API/UI keys and RTL check if changed | Existing users become `emailVerified:true`; map `isAdmin`; retain password login; no Google/profile redesign yet | Existing login/refresh/admin compatibility | Pilot security debt | M |
| TASK-09 | Verify MongoDB version and select index strategy | migration/index scripts, appointment model documentation | none | Inspect `db.buildInfo`/server version. Use equality partial filters with `{occupiesSlot:true}` by default; stop safely and document fallback if unsupported | Supported/unsupported version diagnostics and index rehearsal | Runtime differs from local | S |
| TASK-10 | Implement Release-1 CSRF protection for cookie endpoints | refresh/logout middleware/routes, CSRF utility, cookie config | CSRF token transport/session-expiry UI keys and RTL check | Existing refresh cookies may be invalidated once | Origin/Referer validation, SameSite, missing/wrong CSRF token, cookie attributes | Proxy/origin configuration | M |

## Phase 2 — Dynamic specialties and doctors (Release 1)

| ID | Goal | Backend files | Frontend files | Migration | Tests | Risks | Size |
|---|---|---|---|---|---|---|---|
| TASK-11 | Add Specialty model/service/API | specialty model/service/controller/routes | specialty API/hooks; fr/en/ar keys and RTL check | Seed hard-coded list with reviewed translations and stable keys | CRUD, active ordering, duplicate keys | Bad translations | M |
| TASK-12 | Migrate doctors to one `specialtyId` | Doctor model/service/controller/routes | doctor APIs/hooks/types; translated labels/RTL check | Map legacy strings; report unmapped values; retain compatibility read temporarily | One specialty, inactive rejection, orphan report | Legacy spelling mismatch | M |
| TASK-13 | Remove hard-coded specialty consumers | doctor services/controllers | Home, doctors pages, filters/cards/forms; remove static list; fr/en/ar/RTL check | none beyond TASK-11/12 | Active public list and admin inactive behavior | Cache staleness | M |
| TASK-14 | Specialty admin CRUD and doctor suspension lifecycle | specialty routes; Doctor status/controller/routes; notification hook from TASK-07 | admin specialty/doctor pages; fr/en/ar keys and RTL check | Existing doctors active | In-use deletion blocked; suspension blocks new bookings, preserves futures, and emails patients when address exists | Stranded future appointments | L |

## Phase 3 — Roles, staff, derived patient administration, and security (Release 1)

| ID | Goal | Backend files | Frontend files | Migration | Tests | Risks | Size |
|---|---|---|---|---|---|---|---|
| TASK-15 | Add roles and specialty scopes | User/auth service, JWT loading | AuthContext/role helpers; translated role labels and RTL check | Map `isAdmin` to admin; assign patient/default scopes; report ambiguity | Current-user role loading and stale-claim behavior | Privilege from stale claims | M |
| TASK-16 | Add reusable role/scope middleware | `requireRole.js`, `requireSpecialtyScope.js`, route integration | none | none | Full permission matrix on protected routes | Controller bypass | M |
| TASK-17 | Admin-created staff invitation and forced password change | `StaffInvitation.js`, staff/auth controllers/routes under `/auth` and `/users`, password service | staff APIs/hooks/forms/pages; fr/en/ar keys and RTL check | No public staff registration; migrate existing staff/admin manually | Invitation expiry, required first change, inactive account, email failure | Account lockout | L |
| TASK-18 | Implement `POST /auth/password/change` and `PASSWORD_CHANGE_REQUIRED` flow | auth controller/routes, JWT/session service | forced-change page, login redirect, translated errors and RTL check | Staff receive `mustChangePassword:true`; no plaintext temporary password | Login returns required-change state; change requires current/temporary password; permanent login after change | Bypass through refresh/direct routes | M |
| TASK-19 | Replace admin checks and user deletion with deactivation | all protected controllers/routes; `userController.js` | role/scope guards, Header, admin layout; translated guard/deactivation messages and RTL check | Keep `DELETE /users/:id` compatibility route but make it deactivate, or reject with `ACCOUNT_DEACTIVATION_REQUIRED`; never delete a User with appointment history | History remains linked, inactive account denied, direct URL denial | Orphaned history or hidden admin route | M |
| TASK-20 | Derive doctor patients and retire `doctor.patients` | doctor patient service/controller/routes | replace admin DoctorPatientsPage data/API; translated page and RTL check | Backfill/report references; stop writing `doctor.patients`; remove field only after all reads migrate | Derived list from appointments/PatientProfile, cancelled/history filtering, admin authorization | Slow queries or identity overexposure | M |
| TASK-21 | Pilot refresh-session baseline and audit | `RefreshSession` model/service, refresh/logout/session middleware | session-expiry/re-auth UX; translated messages and RTL check | Invalidate legacy refresh cookies on rollout | Session validity, inactive account, safe errors, audit/redacted logs | Session migration | M |

## Phase 4 — PatientProfile, appointment lifecycle, barcode, and reception (Release 1)

| ID | Goal | Backend files | Frontend files | Migration | Tests | Risks | Size |
|---|---|---|---|---|---|---|---|
| TASK-22 | Create PatientProfile and migrate appointment ownership before status work | `PatientProfile.js`, profile service, appointment model/service | profile/appointment types/hooks; fr/en/ar keys and RTL check | One profile per existing User; migrate every appointment from `patient` to `patientProfileId`; quarantine orphans; retain legacy field for rollback; patient phones remain non-unique | Idempotence, orphan handling, history preservation, duplicate phone warning | Broken references or accidental merge | L |
| TASK-23 | Link profiles for all new online registrations and resolve booking owner | register service/controller and appointment booking service | registration/booking hooks/UI; translated profile errors and RTL check | none after TASK-22 | Every new registration creates a linked PatientProfile in the same transaction; booking resolves `patientProfileId` from authenticated `req.userId` and never trusts a client-supplied patient ID | Partial registration/profile transaction | M |
| TASK-24 | Add appointment status, `occupiesSlot`, timestamps, follow-up refs, audits | Appointment model, status audit, appointment service | appointment cards/details/status labels; fr/en/ar/RTL check | Future -> `booked`; past status requires approved rule; compute local date and occupancy; audit migration | Transition matrix and actor/time audit | Legacy nulls | L |
| TASK-25 | Replace slot indexes with equality partial unique indexes | migration/index script, booking service | none | After TASK-09/22/24 and duplicate approval: replace unconditional doctor/date index with unique `{doctorId,appointmentDateUtc}` and `{patientProfileId,doctorId,clinicLocalDateKey}` filtered by `{occupiesSlot:true}` | Cancelled-slot rebooking, same patient/doctor/day, concurrent races | Index build/version failure | M |
| TASK-26 | Implement secure barcode token and QR/Code128 images | barcode generator/service, Appointment model | ticket/barcode components; fr/en/ar/RTL check | Preserve `HOSP-...` as legacy; random ~16-character tokens for new appointments | Entropy, legacy lookup, QR/Code128 decoding | Scanner compatibility | M |
| TASK-27 | Implement status transitions, cancellation, and timezone no-show | appointment controller/service, cron, routes under `/appointment` | patient appointment cards/actions; fr/en/ar/RTL check | Replace DELETE cancellation with status update; no-show only now that status exists; preserve audit | Allowed transitions, idempotent no-show, no deletion, timezone cutoff | Wrong cutoff | M |
| TASK-28 | Resolve/check-in endpoint and least-privilege projection | scan controller/routes under `/appointment`, scope middleware, audit | scanner API/hooks/page; translated disclosures and RTL check | none | Wrong department masking, concurrent idempotent check-in, legacy code | Privacy leak | L |
| TASK-29 | USB/manual scanner UI and optional camera flag | scan API from TASK-28 | focused scanner input/manual fallback/camera; fr/en/ar/RTL check | none | Focused typing, malformed input, fallback | Device/browser support | M |
| TASK-30 | Print/reprint ticket and audit | print controller/routes under `/appointment`, `TicketPrintAudit` | thermal print view/stylesheet; translated actions and RTL check | none | Payload, reprint log, no secret exposure | Printer CSS variation | M |
| TASK-31 | Automatic normal confirmation and exception workflow | appointment service, notification adapter | status/exception UI; fr/en/ar/RTL check | Backfill confirmation state | Normal booking has no approval bottleneck | Policy ambiguity | S |

## Phase 6 — Walk-in operations (Release 1: in-person link only)

| ID | Goal | Backend files | Frontend files | Migration | Tests | Risks | Size |
|---|---|---|---|---|---|---|---|
| TASK-32 | Walk-in creation, duplicate warning, immediate booking | walk-in controller/routes under `/appointment` or `/users`, patient service | secretary walk-in page/API/hooks; fr/en/ar/RTL check | none | No contact, duplicate names, duplicate phone warning, capacity/slot race | Identity confusion | L |
| TASK-33 | In-person link workflow only | link controller/routes under `/users`; identity-check audit | secretary link UI; fr/en/ar/RTL check | none | No phone-only link, authorization, explicit identity attestation | Social engineering | M |

## Phase 7 — Completion and follow-up (Release 1)

| ID | Goal | Backend files | Frontend files | Migration | Tests | Risks | Size |
|---|---|---|---|---|---|---|---|
| TASK-34 | Atomic completion with optional follow-up | appointment service/controller/routes under `/appointment` | secretary completion/follow-up modal; fr/en/ar/RTL check | none | Completion transition and follow-up slot race | Partial transaction/email timing | L |

## TASK-35 — Daily secretary dashboard (Release 1 pilot gate)
**Dependency:** TASK-16, TASK-20, TASK-28, TASK-29, TASK-30, TASK-32, TASK-33, TASK-34. It must not depend on post-pilot reporting TASK-38.

- **Backend:** workspace controller/service/routes under `/appointment`, today/status/search by name/phone/barcode/specialty, scoped projections and counts.
- **Frontend:** daily dashboard, scanner box, walk-in registration, check-in, completion/follow-up, print/reprint, responsive tablet/desktop layout, Header/menu guards; ship fr/en/ar keys and RTL checks with this task.
- **Migration:** none.
- **Tests:** scope/performance/pagination and Arabic RTL workflow.
- **Risks:** overbroad projections or data exposure.
- **Size:** L.

## After pilot — deferred workflow and identity hardening

| ID | Goal | Dependencies | Main files | Migration/tests | Size |
|---|---|---|---|---|---|
| TASK-36 | Optional single-use printed claim code | TASK-22, TASK-33 | `WalkInClaim`, `/auth` or `/users` claim endpoint, patient claim UI; fr/en/ar/RTL check | Hashed short-lived code, replay/expiry/rate tests; never phone-only | M |
| TASK-37 | Minimal waitlist, feature-flagged and last in walk-in scope | TASK-32, TASK-35 | `WaitlistEntry`, service/routes/UI; fr/en/ar/RTL check | Full-day and promotion race | M |
| TASK-38 | Administrative history and attendance/no-show reporting | TASK-24, TASK-27, TASK-34, TASK-35 | report service/routes/pages; fr/en/ar/RTL check | No medical fields in projections/logs; scope tests | M |
| TASK-39 | Future appointment reassignment/cancellation exception workflow | TASK-14, TASK-27, TASK-38 | doctor/appointment exception service/UI; fr/en/ar/RTL check | Report-before-action and email notification tests | M |
| TASK-40 | Email verification, resend cooldown/rate limits, password/reset tokens | TASK-07, TASK-08, TASK-18 | User/auth routes under `/auth`, rate limiter, frontend auth pages; fr/en/ar/RTL check | Existing users remain grandfathered; new users verify; anti-enumeration/expiry tests | L |
| TASK-41 | Google verified-email login and provider-neutral AuthIdentity | TASK-40, TASK-06 | AuthIdentity and `/auth` Google flow, frontend button/context; fr/en/ar/RTL check | Issuer/audience/signature, verified email, collision/link tests | L |
| TASK-42 | Safe profile/password/email-change contracts | TASK-40/41, TASK-06 | user/profile routes under `/users`, Profile/API/hooks; fr/en/ar/RTL check | Current password, optional Google password, email re-verification, registry races | M |
| TASK-43 | Email ticket/confirmation delivery and My Appointments guarantees | TASK-07, TASK-24/26, TASK-40 | notification templates/service; appointment API/UI; fr/en/ar/RTL check | Email failure never blocks booking; barcode always visible | M |
| TASK-44 | Admin overview and remaining admin workspace | TASK-19, TASK-20, TASK-35 | admin controllers/pages/routes; fr/en/ar/RTL check | Role/filter tests | M |
| TASK-45 | UI polish only | all shipped UI | final responsive/print/accessibility polish; fr/en/ar/RTL regression check | No new feature or missing-key work deferred here | M |
| TASK-46 | Refresh-token rotation, revocation, reuse detection, and session families | TASK-21, TASK-40 | session/re-auth UX; fr/en/ar/RTL check | Store only hashed session identifiers, rotate every refresh, revoke prior token/family on reuse/logout | Rotation/replay/family-revocation tests | L |

## Final dependency audit

1. TASK-00 precedes all test-dependent work.
2. TASK-01 duplicate reporting precedes TASK-06 registry/index approval and all conflict resolution.
3. TASK-06 covers every existing write path: register, user email/phone update, staff creation, doctor create/update; its tests include User-to-Doctor/Staff email-change conflicts.
4. TASK-07 precedes TASK-17/25 notification use and TASK-43 delivery; TASK-09 precedes appointment index creation.
5. TASK-03 only disables deletion; no no-show status work occurs until TASK-24, and the no-show job is TASK-27.
6. TASK-22 migrates `Appointment.patient` to `patientProfileId`; TASK-23 creates profiles for new registrations and resolves booking ownership from the authenticated user before booking is enabled.
7. TASK-14/15/16/17/18/19/20 precede staff and secretary operations; TASK-18 owns the pilot forced-password flow.
8. TASK-20 retires `doctor.patients` and migrates the admin patient page before appointment-derived patient views are accepted.
9. TASK-24 precedes TASK-25 indexes and TASK-27 transitions; TASK-25 uses MongoDB/version strategy from TASK-09 and `occupiesSlot:true` equality filters.
10. TASK-28 precedes TASK-29 scanner UI; TASK-30 print depends on appointment projections/audits.
11. TASK-32/33/34 precede TASK-35; TASK-35 has no dependency on deferred TASK-38 reporting.
12. TASK-36, TASK-37, TASK-38, and TASK-39 are after pilot as requested; TASK-14 is the single Release-1 doctor-suspension lifecycle task, so no duplicate suspension task remains.
13. TASK-10 is the Release-1 CSRF protection; TASK-46 deliberately defers refresh rotation/reuse detection until after the pilot.
14. TASK-40/41/42/43 are after pilot and do not block grandfathered pilot login; TASK-45 is polish only.

**Remaining ordering problem:** none identified for the Release-1 path. The only intentional limitation is that pilot accounts retain grandfathered email/password login until TASK-40 introduces mandatory verification for new registrations. This exception must be explicit in pilot acceptance and security sign-off.

## Commit rule

No task removes a legacy read/write path until its replacement has passed migration and compatibility tests. Every phase includes backend tests, frontend lint/build, migration dry-run where applicable, and a deployable commit. Any new dependency must be justified and reviewed for license/security/support.
