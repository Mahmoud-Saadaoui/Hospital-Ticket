# Changelog

All notable changes to this project are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow
[Semantic Versioning](https://semver.org/): a git tag `vX.Y.Z` per release.

The running version is returned by `GET /api/health` and shown to admins in the
footer. It comes from `backend/package.json`; see [Releasing](#releasing).

Each release lists **Migrations** and says whether a rollback needs a restore
(`docs/OPERATIONS.md`, Rollback). "Restore on rollback: no" means the previous
version runs on the migrated database.

## [Unreleased]

### Added
- Walk-in tickets (T55): the printed ticket shows the date and time, the doctor
  and the clinic phone to call to cancel or change. Its QR opens a read-only
  public page `/t/<token>` (`GET /appointment/public/:token`, rate limited).
- In-app toasts confirm admin actions (doctors, specialties, staff, admins,
  users) and report errors that had no message before (suspend, reactivate).

### Changed
- A doctor's phone number is reserved for that doctor: registration, profile
  edit and walk-in creation refuse it, and a doctor cannot take a number an
  account or patient profile already uses (`PHONE_IN_USE`).
- One look for inline errors (Terracotta panel with an icon) across forms.
- Admin area: the header keeps only the dashboard link, the sidebar scrolls on
  its own, and pages have side gutters.
- With no specialty, "Add a doctor" explains that one is needed and links to
  the specialties page; the API answers `SPECIALTY_REQUIRED`. With a single
  specialty, the doctor form shows it read-only.

Migrations: none. Restore on rollback: no.

## [1.0.0] - Unreleased

First release for a single clinic. Not tagged yet.

### Added
- Patient booking driven by real availability: clinic weekly hours and
  closures, doctor weekly schedules and absences, no double booking.
- Tickets with a QR code; staff scan, mark present, complete with an optional
  follow-up, and handle walk-ins (existing patients are reused).
- Roles `admin`, `staff` (one specialty or all specialties), `patient`; staff and
  admins sign in with a username; several admins with a last-admin guard.
- Patient accounts: email verification, forgot and reset password, Google login.
- Emails: ticket, cancellation, day-before reminder, retry and a failure view.
- Admin: clinic settings and branding, hours and closures, doctors and their
  schedules, schedule-conflict resolution, staff and admin accounts, audit log,
  overview with a setup checklist.
- Personal data: consent and privacy notice, data export, account deletion by
  anonymization, retention job. No medical data is stored.
- French, English and Arabic (RTL).
- Operations: validated configuration, `npm run setup`, `npm run migrate`,
  structured JSON logs, `/health` and `/health/ready`, backup, restore and
  update scripts with a restore drill, CI, end-to-end smoke test.

### Security
- Security review before the first sale (T54): an authorization matrix test for
  every route and role, upload, header and body-size checks. Upgraded Mongoose 9
  (MongoDB driver 7.9), bcrypt 6 and multer 2 to clear critical and high
  advisories. Findings are in `docs/OPERATIONS.md`, Security review.

### Migrations
- `0001-baseline-indexes`. Restore on rollback: not applicable (first release).

## Releasing

1. Set the same `X.Y.Z` in `backend/package.json` and `frontend/package.json`
   (`npm version X.Y.Z --no-git-tag-version` in each folder).
2. Turn the pending entries (`[Unreleased]`, or `[X.Y.Z] - Unreleased`) into a
   `## [X.Y.Z] - YYYY-MM-DD` section with its **Migrations** list.
3. Commit, then tag and push: `git tag vX.Y.Z && git push origin vX.Y.Z`.
4. CI checks the tag against both `package.json` files and this file
   (`backend/scripts/checkRelease.js`), then runs the end-to-end test.
5. Build the images or the deployment from the tag, then roll out with
   `deploy/update.sh vX.Y.Z`, customer by customer, staging first.

Patch (`Z`): fixes only. Minor (`Y`): new features, backward-compatible
migrations. Major (`X`): a change that needs action from the operator or the clinic.
