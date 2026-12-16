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
| T55 | Walk-in ticket: printed contact line and read-only public ticket page | done | T54 |
| T56 | Walk-in patients reach their appointments online (invite and claim by verified email) | done | T55 |
| T57 | Staff dashboard: "the day" view and one search field | todo | T56 |
| T58 | Walk-in booking in a side panel, search first | todo | T57 |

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

---

## Phase L: Staff readability

Context: the staff dashboard shows nine controls before the first patient (scanner, walk-in, date, "Today", doctor, search field, "Search" button, six status tabs), three buttons of equal weight on every row, and a 16-character ticket code nobody reads. The walk-in page uses unstyled native inputs with inline labels (no `walk-in-*` rules exist in `index.css`) and makes staff leave the day list. Both tasks are frontend only: `GET /workspace` already searches every date when `date` is empty, and its items carry `patient.profileId`.

### T57: Staff dashboard: "the day" view and one search field
- **Status:** todo · **Depends:** T56
- **Goal:** Staff open the dashboard and see today's patients at once, with one obvious action per row and one search field that finds a patient or a ticket on any date.
- **Files:** `frontend/src/components/workspace/Workspace.jsx`, `WorkspaceFilters.jsx`, `WorkspaceStatusTabs.jsx`, `WorkspaceTable.jsx`, `frontend/src/utils/workspace.js`, `frontend/src/pages/StaffDashboardPage.jsx`, `frontend/src/index.css`, locales, `frontend/src/test/t08Workspace.test.jsx` (and other tests that assert the old controls).
- **Acceptance:**
  - **Day bar.** The date is shown as a formatted label between "previous day" and "next day" buttons. "Today" appears only when another day is shown. The native date input stays available to jump to a date. The doctor (and, in multi-specialty mode, specialty) select sits in the same bar. "Walk-in patient" and "Scanner" are the only buttons in the header.
  - **Counters.** The status filter is one compact row of counters (All, Booked, Checked in, Completed, No-show, Cancelled) using the existing `counts`. Clicking one filters; the active one uses Cedar.
  - **One search field.** No "Search" button. Typing searches after a short debounce (about 300 ms) once the text is at least 2 characters; clearing it returns to the day view. While a search is active the date filter is ignored (all dates, newest first, date and time shown on each row) and a header says "Results for « … »" with a clear button. Pressing Enter searches at once, so a USB barcode scanner that types the code and Enter finds the ticket. `/` focuses the field when no other field has focus. `?q=` from the failed-email list still works.
  - **Rows.** The "Code" column is removed. Each row has at most one primary button chosen by status (`booked` today: "Check in"; `checked_in`: "Complete"). Print, resend and cancel move to a `⋯` menu (Radix `DropdownMenu`) that also shows the ticket code. Cancel stays styled as destructive. Allowed actions still come from `getRowActions`.
  - **Now line.** In the day view for today, a "Now HH:MM" separator sits between past and upcoming appointments (clinic timezone). It is absent on other days and in search results.
  - The admin appointment list (same `Workspace`) gets the same layout and keeps working.
  - fr/en/ar strings exist; the bar, menu and now line read correctly in Arabic (RTL, logical properties). Only `DESIGN.md` tokens are used.
- **Notes:** no backend change and no new dependency (`DropdownMenu` comes from `@radix-ui/themes`, already installed).

### T58: Walk-in booking in a side panel, search first
- **Status:** todo · **Depends:** T57
- **Goal:** Staff book a walk-in patient without leaving the day list, starting from one field that finds an existing profile or creates a new one.
- **Files:** `frontend/src/pages/WalkInPage.jsx` (its logic moves to a new `frontend/src/components/walkIn/WalkInPanel.jsx`), `frontend/src/components/workspace/Workspace.jsx`, `WorkspaceTable.jsx`, `frontend/src/components/appointments/SlotPicker.jsx` (use), `frontend/src/routes.jsx`, `frontend/src/index.css`, locales, walk-in tests.
- **Acceptance:**
  - "Walk-in patient" on the dashboard opens a side panel (Radix `Dialog` styled as a sheet at the inline end, full screen under 48rem) over the day list. Escape or ✕ closes it.
  - **One patient field.** Typing a name or phone lists matching profiles as you type (existing `usePatientProfileSearch`, minimum length unchanged), each with "Choose". The list ends with "+ New patient « … »", which opens the new-patient fields prefilled: digits go to the phone, text to the first name. A chosen profile shows as a removable chip.
  - New-patient fields use Radix `TextField`, labels above, first and last name side by side, then phone and email (email marked optional, as the backend accepts it empty).
  - Doctor select, then the slot picker starting on today; slots are clickable chips.
  - One submit button that summarises the booking ("Book Ahmed · 09:30 · Dr …"). The duplicate warning, "Use this profile" and "Create anyway" keep their current behaviour, shown inside the panel.
  - On success the panel closes, the day list refetches, and the new row is highlighted briefly.
  - From a search result row, the `⋯` menu offers "New appointment", which opens the panel with that profile already chosen.
  - `/staff/walk-ins` keeps working: it opens the dashboard with the panel open.
  - fr/en/ar strings exist; the panel opens from the inline end and reads correctly in Arabic (RTL). Only `DESIGN.md` tokens are used.
- **Notes:** no backend change and no new dependency.
