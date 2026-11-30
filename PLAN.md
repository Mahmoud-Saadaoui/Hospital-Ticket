# Hospital Ticket App — Product and Technical Plan

## 1. Scope and decisions

This plan covers a single-clinic deployment for Tunisia/Arab markets. Doctors remain non-users; the system stores administrative patient/profile and visit data only, never diagnoses, notes, prescriptions, or medical records.

Confirmed phase-1 decisions:

- Online authentication: email/password and Google; every online account has an email identity. Google login is accepted only for a backend-verified Google ID token with a verified email.
- No WhatsApp, SMS, or OTP. No phone verification. Phone values are normalized to E.164 and treated as unverified contact data only.
- Email verification is mandatory for registration; resend cooldown/rate limits are required. Email is used for ticket/confirmation delivery. A provider-neutral notification interface has an email adapter first.
- Phone is not a safe identity proof. Never auto-claim, link, or merge a walk-in record from a matching phone alone.
- Fixed `Africa/Tunis` timezone in one shared backend/frontend configuration constant, designed to become clinic-configurable later.
- No overbooking in the pilot. A minimal waitlist is deferred to the final task of the walk-in phase.
- Patient phone duplicates are allowed and produce a staff warning. Strict email/phone uniqueness applies to doctors and staff only; online patient email remains unique.
- Existing users are grandfathered as `emailVerified:true` during the pilot migration so the current email/password login continues to work. New-registration verification is a post-pilot hardening task.
- One reception check-in step; no second specialty-desk presence event in phase 1.
- New barcode: short cryptographically random token of approximately 16 characters, rendered as QR and Code 128. Existing `HOSP-...` values remain readable during migration and are retired for new appointments.
- Scan disclosure: both secretary roles see patient name, masked phone (last three digits), doctor, specialty, appointment time, and status; no medical data. An out-of-scope specialty scan returns only `WRONG_DEPARTMENT` plus doctor and specialty.
- Normal bookings are automatically confirmed. Staff/admin handle exceptions rather than adding a universal approval bottleneck.
- Doctor suspension blocks new bookings, preserves existing future appointments, supports reassignment/cancellation by authorized staff, and emails patients when an address exists.
- Secretaries can mark an administrative visit completed and book a linked follow-up.
- Recommended walk-in linking policy: use an in-person secretary link as the authoritative path; optionally add a single-use printed claim code only if the clinic accepts the operational risk and code-expiry/rotation controls. A phone match alone is never sufficient.

Out of scope: AI, automated WhatsApp/SMS reminders, payments, doctor accounts, medical records, and multi-clinic tenancy. Keep notification adapters, clinic settings, audit events, and authorization scopes extensible for them.

## 2. Verified findings

### 2.1 Brief and repository rules

`AGENT.md` is authoritative and requires: code-first verification, no application changes before plan approval, no secrets in logs, no medical data, backend authorization, `{status:"fail",data:{title,code}}` errors, `getApiError`/fr-en-ar keys, logical CSS for RTL, E.164 phones with TN default, application check plus unique index/E11000 handling, and frontend `api -> hooks -> pages` layering. The current branch already has a modified `AGENT.md` and deleted root `plan.md`/`tasks.md`; these pre-existing changes must not be discarded.

### 2.2 Current implementation contradictions and risks

| Area | What the code actually does | Required correction |
|---|---|---|
| User identity | `User.email` is unique; `phone` is required but not unique; both are not protected against `Doctor` collisions. `User.password` is required. | Shared identity/registry strategy, optional patient password, email verification, cross-collection contact policy. |
| Doctor identity | Doctor email/phone have collection-level unique indexes, but only controller checks exist across `Doctor`; no cross-collection protection. Doctor imports a hard-coded enum list. | Dynamic `Specialty`, shared contact registry, one specialty reference, suspension. |
| Roles | `isAdmin` boolean is in model, JWT, middleware, context, Header, and route guards. | `admin`, `main_secretary`, `specialty_secretary`, `patient`; migration-compatible claims and scope middleware. |
| Registration | Requires name, email, phone, password; immediately logs in; no email verification. | Email/password registration creates a pending-verification session; phone optional/unverified; verified Google identity supported. |
| Google/social | No social login or `AuthIdentity`. | Provider-agnostic verified-email identity model; Google phase 1. |
| Password/profile | `PUT /users/:id` effectively requires all four fields through the UI and always hashes `req.body.password`; no current-password check; email/phone changes have no re-verification. | Separate profile, email-change, password-change contracts; optional password for patients; current password required for password changes. |
| Phone normalization | Utility exists and is used in doctor writes, but User registration/profile does not use it. | Normalize all accepted phones to E.164, explicitly retain `phoneVerified:false`; never use it as proof. |
| Appointment model | Has barcode, doctor, User patient, date, image; no status, audit, follow-up, creator, confirmation, or administrative visit fields. | Lifecycle/status/audit/follow-up/walk-in-capable patient relation. |
| Cancellation | `DELETE /appointment/:id` physically deletes the appointment and may remove doctor patient association. | Status transition to `cancelled`; preserve history and audit. |
| Cron | `backend/config/cronJobs.js` runs at 16:01 server local time, deletes appointments through end-of-day, mutates doctor patient arrays. | Stop destructive cleanup; mark eligible booked appointments `no_show` after a timezone-correct cutoff, preserving records. |
| Slot uniqueness | Unique `{doctor, appointmentDate}` blocks reuse after cancellation and has no partial status filter. | Partial unique index for occupying statuses such as `booked`, `checked_in`; transactional writes and E11000 handling. |
| Timezone | Mongoose validator and controller use `Date#getHours`; same-day range uses `setHours`; frontend slot generation uses local browser time; email uses `ar-EG`. | Interpret/validate clinic-local wall time in `Africa/Tunis`, store UTC instants, format with explicit timezone. |
| One-ticket rule | Current code checks one appointment for the same `doctor + patient + local-server day`, then separately limits doctor day to 16 counted appointments. `doctor.patients` is only a historical-ish membership list; it is not the booking rule. Cancel/cron remove data and can remove the list member. | Implement one active appointment per `patientProfile + doctor + clinic day`; do not use `doctor.patients` for it. |
| Capacity | It checks count of all appointments for a doctor/day, not distinct active slots, so cancelled/deleted history currently affects capacity only until deletion. Race safety relies mainly on the unique slot index. | Count active statuses or derive occupied slots; transaction plus partial index; no overbooking. |
| Barcode | `Date.now()+Math.random()` creates `HOSP-...`; only Code 128 PNG generation exists; barcode generation is a middleware before transaction and can create unnecessary work. | `crypto.randomBytes` token, dual QR/Code128, legacy lookup, no sequential data, generation tied to appointment persistence. |
| Scan/check-in | No lookup, manual entry, USB scanner input, camera scanner, scope enforcement, or idempotent check-in. | Dedicated scan endpoint and scoped UI with atomic status transition. |
| Authorization | Some routes use `requireAdmin`; controllers also inspect `isAdmin`; patient appointment GET is owner/admin; no reusable role/scope middleware. | Central `requireRole` and specialty scope checks; backend is authoritative. |
| Doctors | No suspension; delete is allowed even though appointments/history will need preservation. | Deactivate/suspend rather than destructive deletion where historical references exist. |
| Specialties | Backend `utils/specialties.js`, Mongoose enum, `distinct` from doctors, frontend `utils/specialties.js`, home/cards/forms/i18n all hard-code values. | DB collection with localized names, active/order, admin CRUD, active public reads. |
| Email | Nodemailer adapter exists but hard-codes Arabic HTML, has malformed `dir`/style markup, uses server/default locale formatting, and logs email failure. | Provider abstraction, localized templates, explicit `Africa/Tunis`, deliverability configuration, structured safe failure/audit. |
| API errors | Some controllers follow `fail`, but middleware and several 500/404 paths omit stable codes; error handler can log full errors. | Every new endpoint/error has UPPER_SNAKE code and fr/en/ar key; redact operational logs. |
| Frontend stack | `react-router-dom` is v7.18.5 despite brief saying v6; current router APIs are compatible with v7. No secretary routes/guards. | Do not downgrade implicitly; document compatibility and use existing APIs unless dependency change is justified. |
| Frontend architecture | Existing API/hooks/pages layering is present. | Preserve it for all new work; no Axios in pages. |
| i18n/RTL | fr/en/ar resources and document `dir` switching exist; many strings/specialty labels are hard-coded or incomplete. | Add equal keys to all locales and logical CSS; test Arabic screens. |
| Testing | No test scripts/framework are present in the inspected packages. | Select and justify backend integration/unit and frontend component/e2e tooling in the approved implementation plan. |

Additional risks: no refresh-token rotation/revocation model; JWT trusts role claims until expiry; public doctor/specialty routes and error behavior need enumeration review; destructive user/doctor deletion conflicts with audit/history; `doctor.patients` duplicates appointment-derived data; malformed/error responses are inconsistent; `console.error` may expose provider/database details; Google verification and email verification are absent; profile image cleanup can fail independently; no explicit CSRF strategy for cookie refresh/logout; no audit trail; no retention/access policy; no migration framework or backup/rollback process is visible.

## 3. Remaining decisions and recommendations

| Decision | Options | Recommendation |
|---|---|---|
| Walk-in link | (a) single-use printed ticket claim code, (b) in-person secretary link after identity check, (c) both | **(b) default**: safer because phone is unverified and codes can be shared. If self-service is needed, add (a) with a short-lived, hashed, single-use code, explicit patient consent, rate limits, and a secretary-issued reprint/revocation path. Never link by phone alone. |
| Unverified phone conflicts | (a) reject duplicate phone, (b) allow duplicate with warning, (c) maintain a phone registry | **(b)** for patient profiles: phone is contact data, not identity, and must not block a legitimate person. Keep uniqueness/registry strict for staff/doctor contact policy only if the clinic confirms it; otherwise use normalized duplicate flags and staff review. Email remains unique for online identities. |
| Cross-collection contact uniqueness | (a) shared `ContactRegistry`, (b) transactional checks only, (c) duplicate independent indexes | **(a)** with separate registry policy: unique normalized email across online Users, Doctors, and Staff; unique normalized phone across Doctors and Staff only. Patient phone is excluded and may duplicate with a warning. Application checks improve messages; transactions and E11000 remain mandatory. |
| Active patient booking rule | (a) one active booking per patient/doctor/day, (b) one active booking per patient/clinic-day, (c) one active booking per specialty/day | **(a)**: one active appointment per patient profile per doctor per `clinicLocalDateKey`, enforced by the partial equality index. |
| Appointment statuses | (a) `booked, checked_in, completed, cancelled, no_show`, (b) add `pending_confirmation`, (c) add `rescheduled` | **(a)**; automatic normal confirmation removes the bottleneck. Rescheduling is represented by cancel-old + create-new in one transaction, linked by a future `rescheduledTo`/`rescheduledFrom` only if needed. |
| Doctor suspension/future appointments | (a) preserve and staff reassign/cancel, (b) auto-cancel, (c) continue existing only | **(a)**, with email notification and an admin exception report. |
| Walk-in identity proof | (a) government ID capture, (b) in-person visual/clinic policy check without storing ID, (c) no proof | **(b)**; do not store government-ID/medical data in phase 1. Log actor/time and reason, not sensitive document details. |
| Camera scanner | (a) USB/manual only, (b) add camera in phase 1, (c) add behind feature flag | **(c)**: USB/manual is reliable at reception; camera is optional and should not block the core flow. |
| Email verification blocking | (a) block booking until verified, (b) allow booking then restrict delivery, (c) admin exception | **(a)** for online booking, with a clear resend flow; walk-ins do not need online verification. |
| Visit history/reporting | (a) expose administrative history to patient, (b) staff/admin only, (c) aggregate only | **(b)** initially: patient sees appointments, not internal staff notes or operational audit. Reports expose attendance/no-show aggregates to authorized staff/admin. |

## 4. Target data model

All timestamps are stored UTC; every date/day query is converted from `Africa/Tunis`. All email keys are trim/lowercase. All phone values are E.164 with `phoneVerified:false` unless a future approved verifier changes that field (not in this scope).

### User / online account

- `_id`, `firstName`, `lastName`, `name` compatibility field during migration, `email`, `emailNormalized`, `emailVerified`, `emailVerificationTokenHash`, `emailVerificationExpiresAt`, `emailVerificationSentAt`, `phone` optional, `phoneVerified:false`, `profilePhoto {url, publicId}`, `passwordHash` optional/select false, `passwordSetAt`, `mustChangePassword`, `roles[]` enum `{admin, main_secretary, specialty_secretary, patient}`, `specialtyIds[]` for scoped secretaries, `isActive`, `legacyIsAdmin`, `lastLoginAt`, timestamps.
- Indexes: unique `emailNormalized` for non-null online accounts; staff/doctor email and phone uniqueness is enforced through `ContactRegistry` and unique registry indexes. Patient phone is optional, non-unique, and searchable with duplicate warnings; it is never identity proof.
- Staff must have password and email; patients may have password absent when Google-only. Admin-created staff invitation/temporary-password records should be in a separate token collection, not plaintext fields.

### PatientProfile (recommended walk-in model)

- `_id`, `firstName`, `lastName`, normalized searchable name, optional `userId` unique partial, optional `phone` E.164, `phoneVerified:false`, optional `email` for contact only, `emailVerified:false` unless linked to a verified User, `profilePhoto` only when linked/authorized, `source` `{online, walk_in}`, `claimedAt`, `claimedBy`, `claimMethod`, `duplicateReviewStatus`, timestamps.
- Indexes: partial unique `userId`; non-unique phone/name search indexes; do not enforce unique phone for unverified patient profiles. Online User can reference this profile; appointments reference PatientProfile, not directly a mutable login document.
- This preserves walk-in history when no account exists and makes account linking explicit. Existing User patients migrate to one profile each, retaining `userId`.

### Doctor

- `_id`, `fullName`, `specialtyId` required single ObjectId ref, contact email/phone normalized, `bio`, `profilePhoto`, `status` `{active,suspended}`, `suspendedAt`, `suspensionReason` administrative only, timestamps.
- Doctor email and phone are strict unique contacts through `ContactRegistry` (with E11000 handling); index `specialtyId,status`.

### Specialty

- `_id`, `name {fr,en,ar}`, normalized stable key/slug, `active`, `displayOrder`, timestamps, optional `archivedAt`.
- Unique normalized key/slug; indexes `active,displayOrder`. Deletion is blocked when referenced; deactivate instead.

### AuthIdentity

- `_id`, `provider` enum initially `{google}` and future provider strings, `providerUserId`, `userId`, `verifiedEmail`, `emailAtLink`, `createdAt`, `lastUsedAt`.
- Unique compound `{provider,providerUserId}`; unique partial `{provider,userId}` if one identity per provider is desired. Google identity attaches only when provider token is valid, email is verified, and matching email ownership/link proof is satisfied. No automatic merge on unverified data.

### ContactRegistry (recommended for strict cross-collection contacts)

- `_id`, `kind` `{email,phone}`, `normalizedValue`, `ownerType` `{User,Doctor,Staff}`, `ownerId`, `verified` (email may be verified; phone false), timestamps.
- Unique `{kind,normalizedValue}` registry indexes are scoped by policy: email records include online Users, Doctors, and Staff; phone records include Doctors and Staff only. Patient phone values are excluded and may duplicate. TASK-06 creates records/indexes only after the duplicate report is approved and conflicts are resolved. Application checks plus transactions and E11000 handling remain required.

### Appointment

- `_id`, `barcodeToken` unique, `legacyBarcode` optional indexed during transition, `barcodeImages {code128,qr}`, `doctorId`, `specialtyId` snapshot/reference, `patientProfileId`, optional `bookedByUserId`, `appointmentDateUtc`, `clinicLocalDateKey`, `status` enum `{booked,checked_in,completed,cancelled,no_show}`, `confirmationState` (normal bookings auto-confirmed), `cancelledAt/by/reason`, `checkedInAt/by`, `completedAt/by`, `noShowAt/by`, `followUpOf` optional ref, optional `rescheduledTo`, `source` `{online,walk_in}`, `emailDeliveryStatus`, timestamps.
- Indexes: equality-based partial unique `{doctorId,appointmentDateUtc}` with `{occupiesSlot:true}`; equality-based partial unique `{patientProfileId,doctorId,clinicLocalDateKey}` with `{occupiesSlot:true}`; `{clinicLocalDateKey,status,specialtyId}`; `{barcodeToken}` unique; `{legacyBarcode}` sparse unique while legacy records exist. TASK-09 verifies MongoDB support before index creation.
- The active booking rule is one active appointment per `patientProfileId + doctorId + clinicLocalDateKey`. Enforce it with an equality-based partial unique index on those fields filtered by `{occupiesSlot:true}`; do not use patient-per-clinic-day uniqueness.
- Enforce slot occupancy with a second equality-based partial unique index on `{doctorId,appointmentDateUtc}` filtered by `{occupiesSlot:true}`. `occupiesSlot` is transactionally synchronized with status. TASK-09 must inspect the deployed MongoDB version; this equality predicate is the default to avoid relying on `$in` partial-filter support.

### AppointmentStatusAudit

- `_id`, `appointmentId`, `fromStatus`, `toStatus`, `actorUserId`, `reason`, `source` `{api,scan,cron,migration}`, `createdAt`; indexes appointment/time.

### TicketPrintAudit

- `_id`, `appointmentId`, `actorUserId`, `action` `{print,reprint}`, `reason`, `createdAt`, optional workstation metadata; never store scanner raw payload beyond required token/audit.

### WalkInClaim (only if claim-code option is approved)

- `_id`, `patientProfileId`, `appointmentId`, `codeHash`, `expiresAt`, `usedAt`, `issuedBy`, `revokedAt`, attempts/rate state; TTL index on expiry plus lookup hash. Code is never stored plaintext.

### StaffInvitation / EmailVerification / PasswordReset

- Hashed single-use token, user reference, purpose, expiry, consumed timestamp, request metadata needed for abuse controls, and TTL indexes. Never log token/password.

### NotificationDelivery

- `type`, `channel` initially `email`, recipient user/patient reference, template key/locale, appointment reference, provider message ID, status, attempts, lastErrorCode (safe classification), timestamps; indexes status/time. This is the provider-neutral adapter boundary.

### ClinicConfig (future-proof single record)

- `timezone: "Africa/Tunis"`, slot opening `08:00`, closing `16:00`, interval `30`, clinic name/branding, email sender/template settings, optional presence/booking policy flags. Use one document now even though tenancy is out of scope.

## 5. API design

All errors use `{status:"fail",data:{title,code}}`; every listed code gets fr/en/ar translations and a frontend `ERROR_CODE_KEYS` entry. Responses use the existing `{status,data}` envelope. Middleware loads the current user/roles server-side; JWT role claims are hints only and must not be trusted for authorization without current-account validation.

### Authentication and account

| Method/path | Roles | Request | Response / errors |
|---|---|---|---|
| `POST /auth/register` | public | `{firstName,lastName,email,password,phone?}` | `201 {user, verificationRequired:true}`; `EMAIL_EXISTS`, `INVALID_EMAIL`, `WEAK_PASSWORD`, `INVALID_PHONE`, `RATE_LIMITED` |
| `POST /auth/email/verify` | public token | `{token}` | verified account/session; `INVALID_VERIFICATION_TOKEN`, `VERIFICATION_EXPIRED`, `EMAIL_ALREADY_VERIFIED` |
| `POST /auth/email/resend` | public | `{email}` | generic anti-enumeration response; cooldown/rate-limit codes only where safe |
| `POST /auth/login` | public | `{email,password}` | access token + refresh cookie + user/roles; `INVALID_CREDENTIALS`, `EMAIL_NOT_VERIFIED`, `ACCOUNT_INACTIVE`, `PASSWORD_CHANGE_REQUIRED` |
| `POST /auth/google` | public | `{credential}` | backend verifies token/audience/issuer/verified email, creates or signs in; `INVALID_GOOGLE_TOKEN`, `GOOGLE_EMAIL_UNVERIFIED`, `EMAIL_LINK_REQUIRED`, `ACCOUNT_CONFLICT` |
| `GET /auth/refresh`, `POST /auth/logout` | cookie/current session | none | token/session result; `UNAUTHORIZED`, `FORBIDDEN` |
| `POST /auth/password/forgot`, `/auth/password/reset` | public | email/token/new password | generic response or success; `INVALID_RESET_TOKEN`, `RESET_EXPIRED`, `WEAK_PASSWORD` |
| `POST /auth/password/change` | authenticated | `{currentPassword,newPassword}` | success; `PASSWORD_NOT_SET`, `CURRENT_PASSWORD_INVALID`, `WEAK_PASSWORD` |
| `GET /auth/me` | authenticated | none | canonical user, roles, scopes, verification flags |

### Profile

| Method/path | Roles | Request | Response / errors |
|---|---|---|---|
| `PATCH /users/me/profile` | patient/staff/admin owner | changed `{firstName,lastName,phone?,profilePhoto metadata?}` | profile; `INVALID_PHONE`, `PROFILE_CONFLICT`, `VALIDATION_ERROR` |
| `POST /users/me/email/change` | owner | `{newEmail}` | pending verification; `EMAIL_EXISTS`, `EMAIL_CHANGE_REQUIRED` |
| `POST /users/me/email/confirm` | public token | `{token}` | updated account; `INVALID_VERIFICATION_TOKEN`, `EMAIL_EXISTS` |
| `POST /users/me/profile-photo` | owner | multipart image | profile photo; `NO_PHOTO`, `INVALID_IMAGE`, `UPLOAD_FAILED` |

### Public specialties/doctors

- `GET /specialties?active=true`: public active specialties, localized names/order.
- `POST /specialties`, `PATCH /specialties/:id`, `DELETE /specialties/:id`: admin only; delete returns `SPECIALTY_IN_USE`; deactivate is the supported operation. Errors: `SPECIALTY_NOT_FOUND`, `SPECIALTY_KEY_EXISTS`, `SPECIALTY_REQUIRED_TRANSLATION`.
- `GET /doctors?specialtyId=&page=&limit=`: public active doctors only.
- `POST /doctors`, `PATCH /doctors/:id`, `POST /doctors/:id/suspend`, `/reactivate`, `DELETE /doctors/:id`: admin; deletion is blocked when history exists (`DOCTOR_HAS_HISTORY`), suspension errors `DOCTOR_ALREADY_SUSPENDED`, `DOCTOR_HAS_BOOKING_EXCEPTION` as applicable.
- `GET /doctor/doctors/:id/patients`: retain the existing admin route shape during migration, but derive the result from appointments joined to `PatientProfile`; do not read `doctor.patients` after the patient-derivation task. Return only the permitted administrative projection.

### Appointments/patient

- `POST /appointment/new`: patient or secretary; `{doctorId,appointmentDateLocal or ISO,patientProfileId?}`. Preserve the existing prefix and route for compatibility. Transaction validates clinic-local slot, doctor active/specialty, active patient/doctor/day rule, capacity, equality-based partial indexes. Errors: `INVALID_APPOINTMENT_SLOT`, `APPOINTMENT_DATE_IN_PAST`, `DOCTOR_SUSPENDED`, `SLOT_BOOKED`, `PATIENT_ALREADY_HAS_ACTIVE_APPOINTMENT`, `DAY_FULL`, `EMAIL_NOT_VERIFIED`, `PATIENT_NOT_FOUND`.
- `GET /appointment/:id`: owner/admin/scoped staff; least-privilege projection. Keep the existing route shape while changing its implementation to accept the current user as the normal patient lookup.
- `GET /appointment/`: admin and scoped staff; filters date/status/specialty/doctor/name/phone/barcode; projection respects scope.
- `POST /appointment/:id/cancel`: patient before cutoff, staff/admin according to policy; `{reason?}`; status update + audit, never delete. Keep `DELETE /appointment/:id` as a compatibility route that delegates to the status transition until clients migrate. Errors: `INVALID_STATUS_TRANSITION`, `CANNOT_CANCEL_APPOINTMENT`, `APPOINTMENT_NOT_FOUND`.

### Secretary workspace/scanning

- `GET /appointment/workspace/today`: main secretary all specialties; specialty secretary only assigned specialties. Returns counts by status and paginated appointments.
- `GET /appointment/workspace/search?q=&date=&specialtyId=`: scoped search by name/phone/barcode.
- `POST /appointment/scan/resolve`: secretary/admin; `{barcode}` supports new token and legacy `HOSP-...`; returns allowed projection or `WRONG_DEPARTMENT` with doctor/specialty only.
- `POST /appointment/:id/check-in`: secretary/admin; optional `{barcode}`; atomic `booked -> checked_in`, idempotent if already checked in, rejects wrong date/scope/status. Errors: `INVALID_BARCODE`, `APPOINTMENT_NOT_FOUND`, `WRONG_DEPARTMENT`, `CHECK_IN_NOT_ALLOWED`, `ALREADY_COMPLETED`, `ALREADY_CANCELLED`, `ALREADY_NO_SHOW`.
- `POST /appointment/:id/complete`: scoped secretary/admin; `{followUp:{doctorId,date}?}`; atomic completion and optional follow-up creation, administrative fields only. Errors: `COMPLETION_NOT_ALLOWED`, `FOLLOW_UP_SLOT_BOOKED`, `FOLLOW_UP_REQUIRED_DATA`.
- `POST /appointment/:id/print`: scoped secretary/admin; `{reason?}`; returns print payload and creates `TicketPrintAudit`.
- `POST /appointment/walk-ins`: scoped secretary/admin; `{firstName,lastName,phone?,email?,doctorId,date}`; creates/locates a PatientProfile with duplicate warning, books, returns printable ticket. Errors: `POSSIBLE_DUPLICATE_PATIENT`, `DAY_FULL`, `SLOT_BOOKED`.
- `POST /users/patient-profiles/:id/link-user`: admin/secretary with in-person identity check; `{userId,method:"in_person",attestation}`; never accepts phone match as proof. If claim-code option approved, `POST /auth/patient-profiles/claim` accepts `{code}` and consumes the hash.

### Staff/admin

- `POST /users/staff`, `GET /users/staff`, `PATCH /users/staff/:id`, `POST /users/staff/:id/activate`, `/deactivate`, `/reset-invitation`: admin; `{email,name,roles,specialtyIds}` and invitation/temporary credential policy. These are new routes under the existing `/users` prefix. Errors `STAFF_EMAIL_EXISTS`, `ROLE_INVALID`, `SCOPE_REQUIRED`, `STAFF_INACTIVE`.
- `GET /appointment/audit/:id`, `GET /appointment/admin/overview`: admin; filtered operational history under the existing `/appointment` prefix.

## 6. Authorization matrix

| Action | Admin | Main secretary | Specialty secretary | Patient |
|---|---:|---:|---:|---:|
| Configure specialties/config | yes | no | no | no |
| Create/manage doctors | yes | no | no | no |
| Suspend/reactivate doctor | yes | no | no | no |
| Create/manage staff | yes | no | no | no |
| Browse active doctors/specialties | yes | yes | yes | yes |
| Book own appointment | optional | no | no | yes |
| Create walk-in | yes | all specialties | assigned specialties | no |
| View today’s appointments | all | all | assigned only | own only |
| Scan/check in | all | all | assigned only | no |
| Mark completed/follow-up | all | all | assigned only | no |
| Cancel appointment | policy/admin | operational scope | operational scope | own, policy cutoff |
| Print/reprint | all | all | assigned only | own digital ticket only |
| View patient identity | all permitted admin | operational fields | only in assigned scope; wrong scope gets no identity | own |
| View medical data | no such data exists | no such data exists | no such data exists | no such data exists |

## 7. Migration and operational safety

No destructive migration runs without approval. Every migration is idempotent, records a version, uses a backup, and emits a duplicate/conflict report before constraints are tightened.

1. **Backup and inventory.** Snapshot MongoDB; record collection counts, indexes, existing users/doctors/appointments, `HOSP-` values, and current timezone assumptions. Define restore command and rollback owner.
2. **Duplicate report only.** Normalize all emails and phones; report User/User, Doctor/Doctor, User/Doctor duplicates and missing fields. Report duplicate specialty strings, orphan doctors/appointments, duplicate slots, and appointments with invalid dates. Do not change records.
3. **Identity preparation.** Add nullable compatibility fields, `roles`, verification flags, optional password, profile names, active state. Map `isAdmin:true -> admin`; all other existing Users -> `patient`; grandfather existing users as `emailVerified:true` so current login works during the pilot.
4. **Contact strategy.** After explicit duplicate-report approval, populate `ContactRegistry` for doctor/staff email and phone only; resolve conflicts via reviewed mapping before unique indexes. Patient phone conflicts remain duplicate-warning data and never enter strict uniqueness.
5. **Specialties.** Seed one Specialty per hard-coded value with stable keys and localized placeholders that require admin review; map exact legacy doctor strings to IDs. Preserve the misspelling `Opthalmology` as a legacy alias/mapping if data uses it; do not silently lose doctors. Remove enum only after all references are valid.
6. **Patient profiles.** Create one profile per existing User and set `userId`; map appointments to `patientProfileId`. For any orphan/missing patient, quarantine/report rather than delete. Keep legacy `patient` temporarily for rollback.
7. **Appointment status/date.** Set existing future appointments to `booked`; past appointments to `no_show` only after an approved business rule/report, otherwise `booked` plus migration review. Compute `clinicLocalDateKey` with `Africa/Tunis`; preserve UTC instant. Create status audit records with `source:migration`.
8. **Barcode transition.** Keep existing `HOSP-...` as `legacyBarcode`; generate new random tokens only for new/rewritten tickets. Build dual lookup before retiring legacy generation. Detect barcode collisions before unique index.
9. **Index replacement.** After TASK-09 verifies the server version and after PatientProfile/status migration, drop/replace the unconditional doctor/date unique index only after active duplicate report and cleanup approval. Create equality-based `{occupiesSlot:true}` partial indexes for doctor/time and patient-profile/doctor/local-day. Build in a staging/maintenance window and handle failures without deleting data.
10. **Cron replacement.** The destructive job is disabled in Phase 1. Deploy the idempotent no-show status job only after the appointment status field and audits exist; it updates eligible active appointments and creates audit events.
11. **Auth rollout.** Add email verification and Google identity after data migration; existing users get a verification/recovery path. Do not auto-link Google except verified-email rules and explicit conflict handling.
12. **Rollback.** Keep legacy fields and indexes documented until acceptance; rollback is restore snapshot plus reverse feature flag/compatibility reads, not deletion of new audit/history. Each migration reports before/after counts and can be rerun safely.

## 8. External preparation required

- Choose a transactional email provider and configure sender domain, SPF, DKIM, DMARC, bounce/complaint handling, verified return-path, rate/volume limits, templates, and privacy/retention settings. Test deliverability to Tunisian and international providers.
- Confirm clinic timezone/business hours and cancellation/no-show policy.
- Prepare specialty translations, doctor roster, duplicate-resolution decisions, staff roles/scopes, and initial admin account.
- Define secretary identity-check procedure for walk-in linking and duplicate-name warnings; no government-ID storage is planned.
- Confirm thermal printer model, paper width, browser print policy, QR/Code128 scanner hardware, and tablet/desktop support.
- Obtain legal/privacy review for Tunisian personal-data processing, patient notices/consent, access logging, retention/deletion requests, hosting/provider data transfers, and breach response.
- Prepare MongoDB backup/restore, staging data, production deployment, secret management, and email credentials outside source control.

## 9. Test strategy and tooling

TASK-00 establishes Vitest, Supertest (or the selected HTTP adapter), `mongodb-memory-server` replica sets for transaction tests, React Testing Library/jsdom, and shared i18n/router/query-client fixtures. Vitest is recommended to keep backend/frontend JavaScript tooling consistent; the replica set is mandatory because standalone in-memory MongoDB cannot validate Mongoose transactions. Add Playwright only if camera/print browser coverage cannot be covered by component tests.

Critical acceptance scenarios:

- Concurrent bookings for one doctor/slot: exactly one succeeds; cancelled slots can be rebooked; checked-in slots remain protected; no-overbooking day cap is correct.
- Concurrent same-patient bookings: chosen clinic-day rule is enforced atomically.
- Timezone edges around midnight, 08:00, 15:30, 16:00, DST-like library behavior, browser timezone different from Tunis, and cron execution timezone.
- Cross-collection duplicate email/strict contact races, normalized case/phone formats, unverified patient phone conflicts, and E11000 translation.
- Email verification expiry, resend cooldown/rate limits, no account enumeration, password reset, optional Google password, verified/unverified Google email, identity collision/linking, and account deactivation.
- Role matrix: specialty secretary cannot search, scan, complete, print, or view identity outside assigned specialties; backend denial works even when frontend links are manually invoked.
- Scan new token, legacy `HOSP-` token, malformed token, wrong date, cancelled/completed/no-show, idempotent concurrent check-in, and masked disclosure.
- Walk-in duplicate warning, paper ticket, in-person link, optional claim-code replay/expiry/rate limit, and no phone-only merge.
- Doctor suspension blocks new booking, preserves future appointments, sends localized email when available, and supports authorized resolution.
- Completion/follow-up transaction, follow-up slot race, administrative-only history, no medical fields in request/response/logs.
- Arabic RTL layout, logical CSS, all error codes/labels in fr/en/ar, responsive scanner/thermal-print views, and explicit Tunisian date formatting.
- Migration reruns, backup restore, duplicate reports, index build failure, legacy barcode continuity, and no destructive cron behavior.
