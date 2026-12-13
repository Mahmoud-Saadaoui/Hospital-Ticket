# Tasks (v2)

Source plan: `docs/PLAN.md`. These IDs (`T01`…) replace the old `TASK-xx` IDs in `opencode/`.

Rules:
- Work in ID order. A dependency always points to an earlier ID. If a dependency is not `done`, stop.
- One task means one commit. The commit message starts with the ID, for example `T03: atomic status transitions`.
- Each task is done when its acceptance criteria pass as automated tests, the full backend and frontend suites are green, `npm run lint` and `npm run build` are clean, UI strings exist in fr/en/ar, and new pages are checked in Arabic RTL.
- Every new API error has an UPPER_SNAKE `code`, a frontend `ERROR_CODE_KEYS` entry, and fr/en/ar strings.
- Update the **Status** field in this file in the same commit (`todo` → `done`).
- After finishing a task and committing it, move its section to `docs/TASKS-done.md` **in the same commit** (and update its row in the Index).

Status values: `todo`, `partial` (code exists but is incomplete or wrong), `done`.

## Index

| ID | Title | Status | Depends |
|---|---|---|---|
| L01 | Staff cannot be assigned a specialty (specialty mode) | done | none |
| L02 | Missing translation keys and an i18n parity test | done | none |
| L03 | Admin forms use the design system and RTL layout | done | L01 |
| L04 | Admin appointment list shows the right data | done | none |
| L05 | Show the QR code on the patient ticket | done | none |
| L06 | Real camera scanning (optional, behind the flag) | done | none |
| L07 | Clearer scan result card | done | none |
| T01 | Green test suite and pilot auth defaults | done | none |
| T02 | Booking works for any patient profile and counts only active appointments | done | T01 |
| T03 | Atomic status transitions and a real cancel endpoint | done | T01 |
| T04 | Schedule the no-show job | done | T03 |
| T05 | Completion and follow-up API | done | T02, T03 |
| T06 | Workspace API (staff and admin lists) | done | T02 |
| T07 | Patient "my appointments" | done | T02 |
| T08 | Staff dashboard | done | T03, T06 |
| T09 | Complete and follow-up UI | done | T05, T08 |
| T10 | Walk-in reuses existing patients | done | T02, T06 |
| T11 | Remove the in-person link workflow | done | T10 |
| T12 | Safe public doctor projection | done | T01 |
| T13 | Own-profile endpoint fix and photo removal | done | T01 |
| T14 | Single source of truth for Appointment fields; barcode images on demand | done | T02, T05, T07, T10 |
| T15 | Remove legacy user, doctor, and utility code | done | T12, T13 |
| T16 | Validated configuration and production defaults | done | T01 |
| T17 | Login and registration hardening | done | T16 |
| T18 | Staff and admin log in with a username | done | T15, T17 |
| T19 | Staff cannot change their own password | done | T18 |
| T20 | Multiple admins and last-admin guard | done | T18 |
| T21 | "All specialties" staff (reception) | done | T18 |
| T22 | Refresh-token rotation and reuse detection | done | T16 |
| T23 | Admin audit log | done | T20 |
| T24 | Install-time timezone and public clinic endpoint | done | T16 |
| T25 | Setup command | done | T20, T24 |
| T26 | Clinic settings API | done | T24 |
| T27 | Admin settings UI and branding | done | T26 |
| T28 | Clinic weekly hours and closures | done | T24 |
| T29 | Admin UI for clinic hours and closures | done | T28 |
| T30 | Doctor weekly schedule and absences | done | T28 |
| T31 | Admin UI for doctor schedule and absences | done | T30 |
| T32 | Availability service and endpoint | done | T30 |
| T33 | Every booking path enforces availability without double booking | done | T14, T32 |
| T34 | Availability-driven booking UI | done | T33 |
| T35 | Email verification | done | T17, T27 |
| T36 | Forgot and reset password (patients and admins) | done | T35 |
| T37 | Google login | done | T35 |
| T38 | Cancellation emails | done | T03, T27 |
| T39 | Day-before reminder job | done | T04, T38 |
| T40 | Simple delivery retry and failure view | done | T39 |
| T41 | Schedule-conflict resolution UI | done | T08, T31, T38 |
| T42 | Consent and privacy policy | done | T26, T35 |
| T43 | Data export and account deletion (anonymization) | done | T42 |
| T44 | Retention job | done | T04, T43 |
| T45 | Admin overview and setup checklist | done | T08, T25, T27, T31 |
| T46 | i18n parity, RTL pass, bundle split | done | T45 |
| T47 | Structured logging | done | T16 |
| T48 | Migrations runner | done | T16 |
| T49 | Containers and reference deployment | done | T16, T48 |
| T50 | Backup, restore, update scripts, and the operations guide | done | T49 |
| T51 | Continuous integration | done | T49 |
| T52 | End-to-end smoke test | done | T09, T18, T34, T35, T49 |
| T53 | Onboarding guide, versioning, changelog | done | T50 |
| T54 | Security review pass before the first sale | done | T01 to T53 |
| T55 | Walk-in ticket: printed contact line and read-only public ticket page | todo | T54 |
| T56 | Walk-in patients reach their appointments online (invite and claim by verified email) | todo | T55 |

---

## Phase A: Finish partial work (first)

---

## Phase B: Cleanup before the first sale

---

## Phase C: Accounts and roles

## Phase D: Clinic configuration

## Phase E: Schedules and availability (D7)

---

## Phase F: Patient authentication (D6)

---

## Phase G: Notifications

---

## Phase H: Personal data protection (D13)

---

## Phase I: Admin experience

---

## Phase J: Operations

---

## Phase K: Walk-in patients after the first sale

Context: a walk-in profile (`source: "walk_in"`, `userId: null`) is never linked to an account. If the same person registers later, `register` (and Google sign-in) creates a second profile through `ensurePatientProfileForUser`, so `GET /appointment/mine` never shows the walk-in appointments. Side effects: the "one active appointment per patient per doctor per day" index is keyed on `patientProfileId`, so two profiles of one person bypass it, and `GET /users/me/export` and `DELETE /users/me` miss the walk-in appointments. Many walk-in patients (older people) have no email, so a solution must not require an account to book.

### T55: Walk-in ticket: printed contact line and read-only public ticket page
- **Status:** todo · **Depends:** T54
- **Goal:** A patient without email or account, or a relative with a phone, can check an appointment from the printed ticket. Cancelling stays at the desk or by phone.
- **Files:** `backend/services/barcodeService.js`, `backend/services/scanService.js`, `backend/services/printService.js`, a new public ticket service and controller, `backend/routes/appointmentRoutes.js`, `backend/middleware/rateLimit.js` (use), `frontend/src/components/workspace/PrintableTicket.jsx`, `frontend/src/pages/StaffScannerPage.jsx`, a new `frontend/src/pages/PublicTicketPage.jsx` with `api/` and `hooks/` files, `frontend/src/routes.jsx`, locales.
- **Acceptance:**
  - The printed ticket shows the date and time (clinic timezone), the doctor, the clinic phone from `ClinicConfig.contact.phone`, and the line "To cancel or change, call the clinic".
  - The QR encodes the URL `<APP_URL>/t/<barcodeToken>`. Code 128 keeps the bare token.
  - `resolveBarcodeLookup` accepts the bare token or that URL, so USB and camera scanning still work.
  - `GET /appointment/public/:token` (no auth, rate limited) returns only the patient's first name, the doctor's name, the date and time, the status, and the clinic name and phone.
  - An unknown or malformed token returns 404 `APPOINTMENT_NOT_FOUND`, with no detail.
  - Cancelled and anonymized appointments return the status only, with no name.
  - `/t/:token` renders that data in fr/en/ar (RTL). The page offers no cancel button.
- **Notes:** the token is 96 random bits (`generateBarcodeToken`), so it is enough as a read-only bearer. Phone, email, specialty detail, and the barcode images are never returned. Cancelling from this page is deliberately left out: a lost ticket must not let a stranger cancel. If it is wanted later, require the last 4 digits of the profile phone as a second check. No new dependency.

### T56: Walk-in patients reach their appointments online (invite and claim by verified email)
- **Status:** todo · **Depends:** T55
- **Goal:** A walk-in profile with an email can become, or join, an online account, so "My appointments" shows the bookings staff made. Phone alone never links (a phone is not proof of identity).
- **Files:** `backend/models/AuthToken.js`, `backend/models/PatientProfile.js`, `backend/services/authTokenService.js`, `backend/services/patientProfileService.js`, `backend/services/bookingService.js`, `backend/controller/authcontroller.js`, `backend/services/googleAuthService.js`, `backend/services/notifications/emailTemplates.js`, `backend/routes/authRoutes.js`, `backend/routes/userRoutes.js`, new `frontend/src/pages/AcceptInvitePage.jsx`, `frontend/src/pages/patient/AppointmentsPage.jsx` with its `api/` and `hooks/` files, `frontend/src/pages/WalkInPage.jsx`, `frontend/src/utils/apiError.js`, locales.
- **Acceptance:**
  - **Invite.** When a walk-in booking creates a profile with an email that no User owns, the ticket email carries an "Activate your account to follow your appointments" link that names the patient.
    - `POST /auth/invite/accept {token, password, acceptPrivacy}` creates a patient User with `emailVerified: true`, stores consent, and sets `userId` on **that same profile**, with no second profile.
    - The token is single use and expires. An expired, used, or unknown token returns `INVITE_INVALID`.
    - If a User with that email already exists, the invite returns `USER_ALREADY_EXISTS`, and the claim below applies.
  - **Claim.** After a User's email is verified (`verifyEmailToken`, or Google sign-in with a verified email), `GET /users/me/claimable-profiles` lists profiles with `source: "walk_in"`, `userId: null`, `anonymizedAt: null`, an email equal to the account's, and no earlier decline. It returns only the first name, the last name, and the count of appointments.
    - "My appointments" shows "We found clinic appointments under this email for X. Is this you?" with "Yes, add them" and "No".
    - `POST /users/me/claim-walk-in {profileId}` re-checks every condition and requires a verified email (`EMAIL_NOT_VERIFIED`).
    - In one transaction, the claim moves the profile's appointments to the account's profile, marks the walk-in profile `claimedAt`/`claimedBy`/`mergedInto`, clears its contacts, and writes an audit entry.
    - If two active appointments would collide on the per-doctor-per-day unique index, nothing moves and the call returns 409 `CLAIM_CONFLICT`. Staff then cancel one of them.
    - "No" (`POST /users/me/claimable-profiles/:id/decline`) records the decline, so the question does not return.
  - **Prevention.** `POST /users/patient-profiles/check-duplicates` also matches by email, and `WalkInPage` warns when the email already belongs to an account ("This email has an account: book on that patient's profile"). The email itself is never shown.
  - Export and deletion of a claimed account include the moved appointments.
- **Notes:**
  - `AuthToken.userId` is required today: add an `account_invite` purpose with `patientProfileId` and make `userId` required only for the other purposes.
  - The email owner already receives the ticket at that address, so the claim discloses nothing new to them. The user's confirmation covers a parent who books a child under the parent's email (no automatic merge).
  - New codes `INVITE_INVALID` and `CLAIM_CONFLICT` need `ERROR_CODE_KEYS` entries and fr/en/ar strings. No new dependency.
  - Update `docs/PLAN.md` §2.3 and §4.4 if the implementation differs from them.

