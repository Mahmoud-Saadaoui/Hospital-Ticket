# Hospital Ticket App: Product and Technical Plan (v2)

This plan replaces `opencode/PLAN.md`. The code is the source of truth. If this document and the code disagree, verify against the code and fix the document.

Task breakdown: `docs/TASKS.md`. Agent rules: `CLAUDE.md`.

---

## 1. Product

A web application that organizes appointment booking for **one** private clinic, polyclinic, or hospital. The installation can have one doctor or many doctors in several specialties.

- **Patient** (online user): registers with email/password or Google, then verifies the email. The patient picks a doctor and books a free slot, then receives a ticket code (QR + Code 128) by email. The code is also always visible in the app. The patient can cancel a booking before a cutoff set by the admin. Rescheduling works as cancel plus a new booking.
- **Reception / staff**: logs in with a **username + password set by the admin**. There is no self-registration, and staff never change their own password. The dashboard shows today's and upcoming appointments, patients, and doctors of the assigned specialties. Staff can scan the code (patient becomes *present*), mark the visit completed, book a **follow-up** (for example two months later), add walk-in patients, print tickets, and resend tickets.
- **Admin** (owner or director; several admins allowed): has full control. The admin manages the clinic settings (name, logo, contact, default language, opening hours, closures), specialties, doctors, and each doctor's **weekly schedule and absences**. The admin also manages staff (username, password, specialties, active flag), admins, patients, appointments, and the audit log.
- **Doctors are not users.** They have no account and no access. Medical information is **never** stored; medical notes stay on paper.

### Sale model
- **Single-tenant**: one installation (one database and one deployment) per customer. There is no multi-tenancy.
- **No technical licence enforcement** (no licence key, no phone-home). The sale is governed by a contract, and the vendor operates or installs the deployment. This can be revisited later without changing the data model.
- Product goal: production-ready and sellable. Every feature must be configurable by the admin from the UI or set once at install, with no code edits per customer.

---

## 2. Decisions

### 2.1 Confirmed by the product owner (December 2026)
| # | Decision |
|---|---|
| D1 | Staff log in with a **username** (unique, set by the admin). Email is optional for staff. Patients use email or Google. |
| D2 | Staff **cannot** change their own password. Only an admin sets or resets it, and a reset revokes the staff member's sessions. |
| D3 | **Several admins** are allowed. The first admin is created by a setup command at install. The last active admin cannot be deactivated. |
| D4 | Reception is a normal `staff` account with an **"all specialties"** flag. There is no new role. |
| D5 | Patients book, view their tickets, and cancel before an admin-configured cutoff. There is no direct reschedule screen. |
| D6 | **Email verification, forgot/reset password, and Google login are in v1** (not post-pilot). |
| D7 | Opening hours are **interactive**. The admin sets the clinic's weekly hours and closures, and each doctor's weekly schedule and absences. Booking offers only free slots inside these rules. **Two patients can never hold the same slot with the same doctor.** |
| D8 | The time zone is chosen **at install** and cannot change after the first appointment exists. |
| D9 | Email reminder the day before the appointment, in v1. There is no SMS or WhatsApp. |
| D10 | Hosting is **to be decided later** by the vendor. The plan stays hosting-agnostic: a Docker image plus a reference `docker-compose`, configured only by env. |
| D11 | Images (logo, doctor photos) stay on **Cloudinary**, with one account per customer configured in env. |
| D12 | Email goes through **generic SMTP** configured in env. The admin edits only the sender display name. |
| D13 | Privacy: consent at registration, a privacy-policy page, patient data export and account deletion (anonymization), and a configurable retention period. |
| D14 | Languages fr / en / ar (RTL). The admin chooses the clinic's default language. |
| D15 | No technical licence protection (see §1). |

### 2.2 Kept from the old plan (still valid)
- Roles `admin`, `staff`, `patient`. Staff carry `specialtyIds[]`, and scope is resolved server-side. `ClinicConfig.specialtyMode`: in `single` mode every staff member sees everything; in `multi` mode staff see only their specialties (or everything when `allSpecialties`).
- Backend authorization is authoritative. Hiding a link in the UI is not security.
- No medical data. Doctors are directory records.
- Error envelope `{ status:"fail", data:{ title, code } }`, with `code` in UPPER_SNAKE_CASE and translated on the frontend via `ERROR_CODE_KEYS` (fr/en/ar).
- Frontend layering `api/ → hooks/ → pages/`, with no axios calls in pages. Use logical CSS properties for RTL.
- Email: trim and lowercase. Phone: E.164 via libphonenumber-js (default country from config). A phone number is never proof of identity.
- **A doctor's phone is reserved for that doctor** (`PHONE_IN_USE`, 409): no account (User) or patient profile may use it, and a doctor may not take a number an account or a profile already uses. This catches a patient who mistypes their number into a doctor's. Patients may still share a number between them (families, walk-ins: staff only get a duplicate warning). Checked in `services/phoneOwnershipService.js` on register, `PATCH /users/me`, walk-in profile creation, doctor create and update. Application check only: no index spans the three collections.
- Anti-duplicate rule: application check plus unique index plus E11000 handling.
- Appointment statuses `booked → checked_in → completed`, `booked → cancelled | no_show`, and `checked_in → cancelled`. Nothing is physically deleted, and every transition is audited.
- Slot uniqueness: partial unique index `{doctorId, appointmentDateUtc}` where `occupiesSlot:true`. Rule of one active appointment per patient per doctor per clinic day: partial unique `{patientProfileId, doctorId, clinicLocalDateKey}`.
- Random barcode token (`crypto`), QR + Code 128. Scan disclosure is least-privilege: masked phone, and `WRONG_DEPARTMENT` when the appointment is out of scope.
- Normal bookings are confirmed automatically. A failed email never blocks a booking.
- `PatientProfile` is the patient identity for appointments, so walk-ins work without an online account. Booking never requires an account (many patients, often older, have no email). A walk-in reaches the appointments online only through a verified email (T56); a walk-in without email uses the printed ticket and the read-only public ticket page (T55).
- USB/manual scanner first. The camera scanner stays behind a flag.
- Doctor suspension blocks new bookings and keeps existing ones.
- Vitest + Supertest + `mongodb-memory-server` **replica set** (transactions need it).

### 2.3 Old decisions this plan changes (with reason)
| Old decision | New decision | Reason |
|---|---|---|
| Staff log in with email | Username (D1) | Owner decision. Reception staff often have no professional email. |
| Staff may change their password voluntarily (old TASK-18) | Forbidden (D2) | Owner decision. `POST /auth/password/change` currently allows it for staff. |
| Email verification, Google, and password reset after the pilot | v1 (D6) | Sellable product. The ticket goes by email, so the address must be proven. |
| Fixed 08:00–16:00, 30 min slots, cap of 16 per day | Admin-managed clinic and doctor schedules (D7) | The `ClinicConfig.slot*` fields exist but nothing reads them (`utils/timezone.js` uses constants). The cap of 16 is hard-coded in `appointmentController.js`. |
| `Africa/Tunis` hard-coded | Set at install (D8) | Allows sales outside Tunisia at low cost. |
| In-person walk-in to account link (old TASK-33) and claim code (old TASK-36) | **Replaced** (T55, T56). Staff still search existing profiles first. A walk-in with no email keeps a printed ticket and a read-only public ticket page (`/t/<token>`). A walk-in with an email gets an invite to activate an account on the same profile, or, after registering on their own, confirms "Is this you?" to move the appointments to their account. Phone alone never links. | The old link set `userId` on the walk-in profile and always failed with `USER_ALREADY_LINKED`, because every online user already has a profile. Moving appointments, or activating the same profile, avoids that. Dropping the link left the walk-in appointments invisible to a patient who registered later, and older patients often have no email. |
| Waitlist (old TASK-37) | Dropped | Not requested. It conflicts with "no overbooking". |
| Refresh-token session families (old TASK-46) | Simple rotation on refresh plus revoke-all on reset or deactivation | Proportionate to a single-clinic deployment. |
| Admin analytics (old TASK-44) | Small overview (today's counts, no-show rate, upcoming) | Avoid scope creep. |
| Legacy compatibility fields and migration scripts (`HOSP-` barcodes, `isAdmin`, `legacyIsAdmin`, `patient`/`doctor` duplicates, `appointmentDate` plus `appointmentDateUtc`, `scripts/migrate*.js`) | **Removed before the first sale** | The database was recreated fresh (`opencode/PROGRESS.md`). There is no legacy data to protect, and dual fields already cause bugs (see `docs/archive/AUDIT-2026-12-05.md` §3.2). |
| Doctor email and phone required and unique | Optional (unique when present; a doctor's phone is also refused for any account or patient profile) | A doctor is a directory entry. Requiring contacts blocks data entry and exposes personal data. A mistyped patient number must not land on a doctor's. |
| Patient profile photo upload | Removed | Data minimization. It serves no booking purpose. |

---

## 3. Audit of the existing code
Archived (as of December 5, 2026): `docs/archive/AUDIT-2026-12-05.md`.

---

## 4. Architecture

### 4.1 Stack (unchanged)
- Backend: Node.js, Express 4, Mongoose 9, MongoDB **replica set** (required for transactions; a single-node replica set is fine), bcrypt, jsonwebtoken, nodemailer, bwip-js, cloudinary, multer, libphonenumber-js, node-cron.
- Frontend: React 19, Vite, React Router 7, TanStack Query, Radix Themes, i18next (fr/en/ar, RTL).
- New dependencies allowed by this plan (justification required in the task commit): `google-auth-library` (verifying Google ID tokens; official), `@playwright/test` (dev only, E2E smoke test). Anything else must be justified in the task first.

### 4.2 Runtime shape
```
Browser ──HTTPS──> reverse proxy (Caddy/nginx)
                     ├── /        → static frontend (vite build)
                     └── /api/*   → backend (Express, one instance)
backend ──> MongoDB (replica set) · SMTP · Cloudinary
backend in-process jobs (node-cron, only when RUN_JOBS=true): no-show, reminders, retention
```
- **Same origin** for the frontend and `/api` (the Vite dev proxy already uses `/api`). The refresh cookie becomes `SameSite=Lax`, `Secure`, `HttpOnly`, `Path=/api/auth`.
- One backend instance per customer. The in-memory rate limiter is acceptable and documented. Jobs are idempotent, so a duplicate run is harmless.

### 4.3 Backend layout (target conventions)
`routes/` (wiring and middleware only) → `controller/` (HTTP mapping) → `services/` (business rules, transactions) → `models/`. Shared: `utils/apiError.js` (`fail`), `config/env.js` (validated env, new), `jobs/` (scheduled jobs, new), `migrations/` (versioned, new). Controllers do not define their own `fail`; they import it.

### 4.4 Data model (target, after the cleanup tasks)
- **User**: `name`, `email?` (unique when present; required for patients), `username?` (unique, lowercase; required for staff and admin), `passwordHash?` (absent for Google-only patients), `roles[]`, `specialtyIds[]`, `allSpecialties`, `isActive`, `emailVerified`, `patientProfileId?`, `consent {version, acceptedAt}`, `createdByUserId`, `lastLoginAt`, `anonymizedAt?`.
- **AuthIdentity**: `{provider:"google", providerUserId, userId, emailAtLink}`, unique `{provider, providerUserId}`.
- **AuthToken**: `{userId, purpose: email_verify|password_reset|account_invite, tokenHash, expiresAt, usedAt}`, with a TTL index. `account_invite` carries `patientProfileId` and has no `userId` until it is accepted (T56).
- **RefreshSession**: existing, plus rotation (`replacedBy`, reuse ⇒ revoke all of the user's sessions).
- **PatientProfile**: existing (`firstName`, `lastName`, `phone?`, `email?`, `userId?`, `source`), photo removed. For T56: `claimedAt`, `claimedBy`, `mergedInto?` (set when its appointments move to an account's profile) and `claimDeclinedBy[]`.
- **Specialty**: existing.
- **Doctor**: `fullName`, `specialtyId`, `email?`, `phone?`, `bio`, `profilePhoto`, `status`, `slotDurationMinutes?` (override), `weeklySchedule: [{weekday 0-6, start "HH:mm", end "HH:mm"}]` (several intervals per day allowed). `patients[]` is removed.
- **DoctorAbsence**: `{doctorId, startDate, endDate (clinic-local date keys), reason?, createdBy}`.
- **ClinicConfig** (singleton): `timezone` (set at install), `specialtyMode`, `defaultSpecialtyId`, `name {fr,en,ar}`, `logo {url, publicId}`, `contact {phone, address, email}`, `defaultLanguage`, `defaultPhoneCountry`, `emailSenderName`, `weeklyHours: [{weekday, open, close} | closed]`, `defaultSlotDurationMinutes`, `cancellationCutoffHours`, `reminderEnabled`, `noShowGraceMinutes`, `retentionYears`, `privacyPolicy {fr,en,ar, version}`, `setupCompletedAt`.
- **ClinicClosure**: `{dateKey, label?}` (holidays, exceptional closures).
- **Appointment**: `barcodeToken` (unique), `doctorId`, `specialtyId`, `patientProfileId`, `bookedByUserId`, `appointmentDateUtc`, `durationMinutes`, `clinicLocalDateKey`, `status`, `occupiesSlot`, transition timestamps and actors, `cancelReason`, `followUpOf?`, `source`, `reminderSentAt?`. Barcode images are **generated on demand** from the token and are not stored as base64 in each document.
- **DoctorDayLock**: `{doctorId, dateKey, version}`, a write-conflict anchor for race-safe booking (§5).
- Audit: `AppointmentStatusAudit`, `TicketPrintAudit`, `NotificationDelivery` (existing), plus `AdminAuditLog {actorUserId, action, targetType, targetId, at, meta (no secrets, no PII beyond IDs)}`.
- `ContactRegistry` stays (email uniqueness across User and Doctor; doctor phones unique among doctors; usernames are unique on User directly). Phone exclusivity between doctors and people is the application check described in §2.2.

### 4.5 API surface (summary; prefixes kept: `/auth`, `/users`, `/doctor`, `/appointment`, `/specialties`; new: `/clinic`)
- `/auth`: `register`, `login {identifier,password}`, `google {credential}`, `invite/accept {token,password,acceptPrivacy}` (T56), `email/verify`, `email/resend`, `password/forgot`, `password/reset`, `password/change` (patients and admins only), `refresh` (rotates), `logout`, `csrf`, `me`.
- `/clinic`: `GET /public` (name, logo, contact, languages, timezone, specialtyMode, privacy policy). Admin: `GET/PATCH /settings`, `PUT /hours`, `GET/POST/DELETE /closures`.
- `/doctor`: `GET /` (public, active only, safe projection, `?specialtyId=&page=`), `GET /:id`, `GET /:id/availability?from=&to=` (public: free slots), admin CRUD, `PUT /:id/schedule`, `GET/POST/DELETE /:id/absences`, suspend/reactivate, photo.
- `/appointment`: `POST /new` (patient: self; staff/admin: `patientProfileId`), `GET /mine`, `GET /workspace?date=&status=&specialtyId=&doctorId=&q=&page=` (scoped), `POST /:id/cancel`, `POST /:id/complete {followUp?}`, `POST /scan/resolve`, `POST /:id/check-in`, `POST /:id/print`, `POST /:id/resend-ticket`, `GET /:id/ticket-image?format=qr|code128`, `POST /walk-ins`, `GET /public/:token` (no auth, rate limited, read-only minimal view, T55).
- `/users`: `GET/PATCH /me`, `GET /me/export`, `DELETE /me` (anonymize), `GET /me/claimable-profiles`, `POST /me/claimable-profiles/:id/decline`, `POST /me/claim-walk-in {profileId}` (T56). Admin: staff CRUD (username), admins CRUD, patients list, `GET /audit`. Staff/admin: `GET/POST /patient-profiles?q=` (scoped search, duplicate check).

### 4.6 Authorization matrix
| Action | Admin | Staff (in scope) | Patient |
|---|:-:|:-:|:-:|
| Clinic settings, hours, closures, specialties, doctors, schedules, absences | ✔ | ✘ | ✘ |
| Manage staff and admins, reset staff password | ✔ | ✘ | ✘ |
| Change own password | ✔ | **✘** | ✔ |
| Browse doctors and availability | ✔ | ✔ | ✔ (public) |
| Book | ✔ any profile | ✔ profiles, doctors in scope | own profile only, verified email |
| Workspace list and search | all | in scope | ✘ |
| Scan, check-in, complete, follow-up, print | ✔ | in scope | ✘ |
| Cancel | ✔ | in scope | own, before cutoff |
| Resend ticket | ✔ | in scope | own |
| Export or delete own data | n/a | n/a | ✔ |
| Audit log | ✔ | ✘ | ✘ |

---

## 5. Scheduling and booking integrity

**Slot generation** (one service, `services/availabilityService.js`, shared by every booking path and the availability API):
1. Clinic day open? Check `ClinicConfig.weeklyHours[weekday]` and that the day is not in `ClinicClosure`.
2. Doctor works that weekday? Intersect `Doctor.weeklySchedule[weekday]` intervals with the clinic hours.
3. Is the doctor absent? Exclude days covered by `DoctorAbsence`.
4. Slicing: build slots of `doctor.slotDurationMinutes ?? clinic.defaultSlotDurationMinutes`, starting at each interval start, in the **clinic timezone**, and convert to UTC.
5. Remove past slots (plus a configurable minimum lead time) and slots that overlap an occupying appointment of that doctor (`[start, start + durationMinutes)`).
6. The doctor must be `active`, and the specialty must be active.

**No double booking.** These guarantees hold under concurrency:
- Hard guarantee 1 (existing): partial unique index `{doctorId, appointmentDateUtc}` where `occupiesSlot:true`, so the same start time can never be held twice.
- Hard guarantee 2 (new): booking runs in a transaction that first performs `DoctorDayLock.findOneAndUpdate({doctorId, dateKey}, {$inc:{version:1}}, {upsert:true, session})`. Two concurrent bookings for the same doctor and day then hit a write conflict, and the loser retries (Mongoose `withTransaction` retries `TransientTransactionError`). The overlap check (different durations after a schedule change) is therefore serialized and race-safe.
- Patient rule (existing): partial unique `{patientProfileId, doctorId, clinicLocalDateKey}`.
- E11000 maps to `SLOT_BOOKED` or `PATIENT_ALREADY_HAS_APPOINTMENT`. The UI refreshes availability.

**Schedule changes**: they never move or delete existing appointments. When an absence, closure, or schedule change leaves booked appointments outside the new rules, the API returns them as `conflicts`. Admin or staff then cancel them (the patient gets an email) or rebook them manually.

**Timezone**: `ClinicConfig.timezone` is written by the setup command. The API refuses changes once any appointment exists. The backend reads it through one accessor, which replaces the `CLINIC_TIMEZONE` constant. The frontend gets it from `GET /clinic/public` and formats with `Intl` in that zone, never in the browser zone.

**Jobs** (node-cron in clinic timezone, `RUN_JOBS=true`, idempotent):
- No-show: `booked` appointments whose `start + noShowGraceMinutes` has passed at the end of the clinic day become `no_show`, with an audit entry.
- Reminder: about 24 h before, sent once (`reminderSentAt`), skipped if cancelled.
- Retention: anonymization per §7.

---

## 6. Security

- **Authentication**: bcrypt cost ≥ 12 for new hashes. Shared password policy (≥ 10 chars, not all-numeric, not equal to the username or email). Access JWT lasts 15 min and the user is reloaded on every request (already done). The refresh token is an opaque random value, stored hashed, rotated on every refresh; reuse revokes all of the user's sessions. Revoke all sessions on password reset, deactivation, and account deletion.
- **Login**: `{identifier, password}` must be strings (reject objects: no operator injection). Normalize and trim. Generic `INVALID_CREDENTIALS`. Rate limit per IP and per identifier. Set `app.set("trust proxy", 1)` behind the proxy.
- **Google**: verify the ID token server-side (`google-auth-library`, audience = env client ID, `email_verified` must be true). Link to an existing account only when the emails match **and** the existing account's email is verified. Otherwise return `ACCOUNT_LINK_REQUIRED`.
- **Tokens** (verify and reset): 32 random bytes, stored as a SHA-256 hash, single-use, verification valid 24 h and reset valid 1 h, TTL index. Responses are generic (no account enumeration), and resend has a cooldown.
- **Input**: every endpoint validates types and lengths. `express.json` has a 100 kB limit (exists). ObjectIds are validated (exists). Uploads are images only, with a size limit and magic-byte check (`validateImageFile` exists).
- **Transport and cookies**: HTTPS only (proxy). HSTS. Cookies are `Secure; HttpOnly; SameSite=Lax`. CSRF double-submit on cookie-authenticated endpoints (exists). CORS allows only `APP_ORIGIN` from env.
- **Headers**: keep the existing API headers. The proxy sets a frontend CSP that allows only self, Cloudinary images, and Google Identity Services.
- **Authorization**: `requireRole` plus scope checks in services for every staff action, including on the **target appointment**, not only on the doctor. Tests cover each route against each role.
- **Secrets**: only in env. Never logged, never returned. `.env.example` is committed and `.env` is ignored (already the case). Boot fails when required env is missing (`config/env.js`).
- **Logging**: JSON lines, with request ID, route, status, and duration. No bodies, tokens, passwords, emails, or phones in logs.
- **Dependencies**: `npm audit --omit=dev` in CI (fail on high or critical). Monthly update window.
- **Admin audit**: every admin or staff action that changes accounts, settings, schedules, or appointments is recorded (existing appointment and print audits plus the new `AdminAuditLog`).

---

## 7. Personal data protection

Legal frame: Tunisian Organic Law 2004-63 (INPDP) and, for export customers, GDPR-like expectations. **The clinic is the data controller; the vendor is the processor.** The contract must say so. Each customer needs legal review and an INPDP declaration; the vendor provides the template text.

- **Minimization**: stored data is name, email, optional phone, appointments, and audit. No medical data, diagnosis, notes, or ID documents. No patient photos (removed).
- **Consent and notice**: registration requires accepting the privacy policy (versioned text edited by the admin in fr/en/ar). `consent.version` and `acceptedAt` are stored. A public `/privacy` page is available.
- **Access**: least privilege by role and specialty. Scan disclosure is masked. Staff never see patients outside their scope (in multi mode).
- **Patient rights**: `GET /users/me/export` (JSON of the account, profile, appointments). `DELETE /users/me` anonymizes the User and the linked PatientProfile (name → "Deleted patient", contacts removed, identities and tokens removed, sessions revoked). Appointments are kept for statistics and audit. Admins can do the same for walk-in profiles on request.
- **Retention**: `retentionYears` (admin, default 5; the clinic sets the legal value). A monthly job anonymizes patient profiles with no appointment in that window. `NotificationDelivery` is purged after 12 months. Audits are kept for `retentionYears`.
- **Email content**: tickets contain the clinic name, doctor, date and time, and code. No specialty detail beyond the doctor's specialty, and no medical content.
- **Backups**: encrypted at rest (storage-level), with limited retention (for example 30 daily backups). Anonymization propagates as old backups expire; this is documented in the privacy notice.
- **Breach procedure**: documented in `docs/OPERATIONS.md` (who to notify and timelines).

---

## 8. Testing

- **Backend**: Vitest + Supertest + `mongodb-memory-server` replica set (existing). Each task adds tests for its acceptance criteria. Mandatory suites:
  - Authorization matrix: every route against anonymous, patient, staff out of scope, staff in scope, and admin.
  - Booking concurrency: N parallel bookings for one slot produce exactly 1 success. Parallel bookings with different durations produce no overlap. A cancelled slot can be rebooked.
  - Availability: weekly hours, closures, absences, doctor override durations, timezone edges (midnight, DST zone, browser zone ≠ clinic zone).
  - Auth: verification and reset tokens (expiry, single use, no enumeration), Google token mocks, refresh rotation and reuse, staff password-change ban, last-admin guard, login injection attempt.
  - Jobs: no-show, reminder, and retention are idempotent.
  - Privacy: export content, anonymization completeness, no PII in logs (log-capture assertion).
- **Frontend**: Vitest + Testing Library. Hooks and pages with mocked API, error-code translations present in fr/en/ar (key-parity test), RTL rendering check for new pages.
- **E2E smoke** (Playwright, one browser, against the docker-compose stack): register → verify (mail captured by a test SMTP sink) → book → staff login by username → scan → complete with follow-up → patient sees the new ticket.
- **CI** (GitHub Actions): backend tests, frontend lint, test, and build, `npm audit`, docker build. E2E runs on tags.
- Definition of done for a task: its tests pass, the full suite is green, lint and build are clean, fr/en/ar keys exist, and it is one commit.

---

## 9. Deployment and onboarding a new clinic

Hosting is decided later (D10). These artefacts work on a VPS, a PaaS with containers, or an on-premise server:
- `backend/Dockerfile`, `frontend/Dockerfile` (static build served by Caddy), `deploy/docker-compose.yml` (Caddy with automatic HTTPS, backend, MongoDB single-node replica set with a volume), `deploy/.env.example`.
- MongoDB Atlas works by setting `DATABASE_URI` and dropping the mongo service.

**Onboarding checklist** (`docs/ONBOARDING.md`, produced by a task):
1. Prerequisites: domain and DNS, SMTP account (SPF, DKIM, DMARC on the sender domain), Cloudinary account, Google OAuth client (authorized origin = clinic domain), server or PaaS.
2. Fill in `.env` (validated at boot): `APP_ORIGIN`, `DATABASE_URI`, JWT secrets (generated), SMTP, Cloudinary, `GOOGLE_CLIENT_ID`, `RUN_JOBS=true`.
3. `docker compose up -d`, then `docker compose run backend npm run migrate`.
4. `docker compose run backend npm run setup`. This interactive or flag-driven command sets the timezone, default language, specialty mode, and clinic name, and creates the first admin (username and password). It is idempotent and refuses to run twice for the admin.
5. The admin logs in and follows the in-app **setup checklist**: logo and contact, privacy text, weekly hours and closures, specialties, doctors and schedules, staff accounts, test booking and test email.
6. Hand-over: backup verified (restore drill), monitoring URL (`/api/health/ready`), support contact.

---

## 10. Update process

- **Versioning**: SemVer git tags (`vX.Y.Z`) and `CHANGELOG.md`. Docker images are tagged with the version. The version is shown in the admin footer and returned by `GET /api/health`.
- **Migrations**: `backend/migrations/NNNN-name.js` with `up()` only, idempotent, recorded in a `schema_migrations` collection, run by `npm run migrate` before the new version starts. Migrations must be backward-compatible with the previous version for one release (expand, then contract).
- **Procedure** (`deploy/update.sh`, documented in `docs/OPERATIONS.md`):
  1. Backup (`mongodump` to a timestamped archive) and verify its size is non-zero.
  2. Pull the new image tag.
  3. Run migrations.
  4. Restart the backend and frontend.
  5. Health check, then the smoke test.
  6. On failure: redeploy the previous tag. Restore the backup only if a migration was not backward-compatible.
- Each customer is pinned to a tag. Updates roll out customer by customer, starting with an internal staging instance.

---

## 11. Out of scope (v1)
Medical records, doctor accounts, payments, SMS or WhatsApp (the best channel for patients without email: first candidate after v1), multi-tenancy, waitlist, claim codes typed at the desk, family or dependant accounts, mobile native apps, technical licence enforcement, advanced analytics.
