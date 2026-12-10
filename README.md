# Hospital Ticket App

Appointment booking for **one** private clinic, polyclinic or hospital. Each clinic
gets its own installation (single tenant).

- **Patients** register with email and password or Google, verify their email, pick
  a doctor and book a free slot. They receive a ticket (QR code and Code 128) by
  email and can cancel before a cutoff set by the clinic.
- **Staff (reception)** sign in with a username set by the admin. They see the day's
  appointments for their specialties, scan tickets, mark patients present, complete
  visits with an optional follow-up, add walk-ins, and print or resend tickets.
- **Admins** manage the clinic settings and branding, opening hours and closures,
  specialties, doctors and their weekly schedules and absences, staff and admin
  accounts, and the audit log.

Doctors are directory records, not users. **No medical data is stored.**
The interface is available in French, English and Arabic (RTL).

Current version: see `CHANGELOG.md` (`GET /api/health` returns the running version).

## Stack

| Part | Technologies |
|---|---|
| Backend | Node.js, Express 4, Mongoose 9, MongoDB **replica set** (transactions) |
| Frontend | React 19, Vite, React Router 7, TanStack Query, Radix Themes, i18next |
| Tests | Vitest, Supertest, mongodb-memory-server, Testing Library, Playwright (e2e) |
| Services | SMTP (emails), Cloudinary (logo and doctor photos), Google Identity (optional) |

## Repository layout

```
backend/    Express API (routes → controller → services → models), jobs, migrations
frontend/   React app (api/ → hooks/ → pages/), translations in src/locales/
e2e/        end-to-end smoke test with its own throwaway stack
deploy/     backup, restore, restore drill and update scripts
docs/       plan, tasks, onboarding and operations guides
```

## Quick start (development)

Requirements: Node.js 22 (20.19 at least), and MongoDB running as a replica set (a
single-node replica set is enough).

```bash
# Backend: http://localhost:5000
cd backend
cp .env.example .env        # then fill in DATABASE_URI, ACCESS_TOKEN_SECRET, ...
npm install
npm run migrate             # create collections and indexes
npm run setup -- --timezone Africa/Tunis --language fr \
  --clinic-name "My Clinic" --admin-username admin --admin-name "Admin"
npm run dev

# Frontend: http://localhost:5173 (proxies /api to the backend)
cd frontend
cp .env.example .env.local  # optional
npm install
npm run dev
```

`npm run setup` creates the first admin. It asks for the password with a hidden
prompt and never prints it. Every environment variable is documented in
`backend/.env.example` and `frontend/.env.example`. The backend refuses to start
when a required variable is missing or invalid.

## Commands

| Folder | Command | Purpose |
|---|---|---|
| `backend` | `npm run dev` / `npm start` | Run the API (nodemon / node) |
| `backend` | `npm test` | Unit and API tests (in-memory MongoDB) |
| `backend` | `npm run migrate` | Apply pending database migrations |
| `backend` | `npm run setup` | Clinic timezone, language, name and first admin |
| `frontend` | `npm run dev` | Development server |
| `frontend` | `npm test` / `npm run lint` / `npm run build` | Tests, ESLint, production build |
| `e2e` | `npm test` | Full scenario in Chromium against a throwaway stack |

## Deployment

The app is served from one origin: a reverse proxy serves the built frontend on `/`
and forwards `/api/*` to the backend with the prefix stripped, over HTTPS.
Containers and hosting are set up by the operator.

- `docs/ONBOARDING.md`: bring up a new clinic, from an empty server to the hand-over
  (DNS, SPF, DKIM, DMARC, SMTP, Cloudinary, Google OAuth, setup, acceptance test).
- `docs/OPERATIONS.md`: backups, restore, updates and rollback, logs, the security
  review and the personal data breach procedure.
- `CHANGELOG.md`: releases and the release procedure (`vX.Y.Z` git tags).

## Security and personal data

- Roles `admin`, `staff` and `patient`. The backend enforces role and specialty
  scope on every route; `backend/tests/authorizationMatrix.test.js` checks each
  route against each role.
- Refresh tokens are rotated and stored hashed. Cookies are `HttpOnly`,
  `SameSite=Lax` and `Secure` in production, with CSRF protection.
- Logs never contain passwords, tokens, emails or phone numbers.
- Patients accept the privacy policy, can export their data and delete their
  account (anonymization). A retention job anonymizes inactive patients after
  the retention period set by the clinic (5 years by default).

## Contributing

- Plan: `docs/PLAN.md`. Work queue: `docs/TASKS.md` (finished: `docs/TASKS-done.md`).
- Rules and conventions (errors, layering, i18n, one commit per task): `CLAUDE.md`.
- CI (`.github/workflows/ci.yml`) runs the tests, lint, build and
  `npm audit --omit=dev --audit-level=high` on every push, and the end-to-end test
  on tags.
