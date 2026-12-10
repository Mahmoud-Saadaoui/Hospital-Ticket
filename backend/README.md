# Hospital Ticket App: backend

Express 4 + Mongoose 9 API for single-tenant appointment booking (one clinic or hospital).
The project plan is in `docs/PLAN.md` and the work queue in `docs/TASKS.md`.

## Requirements

- Node.js 22 (20.19 at least, required by the MongoDB driver)
- MongoDB running as a **replica set** (bookings and status changes use transactions)

## Run

```bash
npm install
npm run migrate # apply pending database migrations (indexes, data changes)
npm run dev     # nodemon
npm start       # plain node
npm test        # Vitest + Supertest + mongodb-memory-server
```

## Migrations

`migrations/NNNN-name.js` files export an idempotent `up({ connection, mongoose })`.
`npm run migrate` runs the pending ones in order and records each in the
`schema_migrations` collection; rerunning it is safe. The first failure stops the
run (it is not recorded) and the command exits with code 1.

`0001-baseline-indexes` creates every collection and syncs the schema indexes.
In production the app does not build indexes itself and refuses to start while a
migration is pending; in development it builds them and only logs a warning.

## Configuration

Settings come from environment variables (a `.env` file in this folder for local work).
Never commit `.env`. Every variable is documented in `.env.example`.

`config/env.js` validates the environment at startup. When a required variable is
missing or a value is invalid, the process prints the list of problems (variable
names only, never values) and exits with code 1. Required: `DATABASE_URI`,
`ACCESS_TOKEN_SECRET` (≥ 32 characters in production) and, in production, `APP_ORIGIN`.

The app is deployed same-origin: the reverse proxy serves the frontend on `/` and
forwards `/api/*` to this server with the prefix stripped. CORS and the CSRF origin
check allow only `APP_ORIGIN`. Auth cookies are `HttpOnly` (refresh only),
`SameSite=Lax`, `Path=/api/auth`, and `Secure` in production.

## Layout

```
server.js    entry point: load and validate env, connect, listen
app.js       Express app (createApp), used by server.js and tests
routes/      HTTP routes and middleware chains
controller/  request parsing and responses
services/    business rules
models/      Mongoose schemas
middleware/  auth (verifyJWT, requireRole, requireSpecialtyScope), CSRF, uploads
jobs/        background jobs (no-show)
utils/       shared helpers (apiError, timezone, normalizePhone, cloudinary)
tests/       Vitest suites
```

Routes are mounted under `/auth`, `/users`, `/doctor`, `/appointment` and `/specialties`.
`GET /health` is a liveness check; `GET /health/ready` pings the database and returns 503 when it is down.

## Conventions

- Roles are `admin`, `staff` and `patient`, stored only in `User.roles`. The backend
  enforces role and specialty scope; hiding UI is not security.
- Doctors are directory records, not users. No medical data is stored.
- Errors use `fail(res, status, title, CODE)` from `utils/apiError.js`, which returns
  `{ status: "fail", data: { title, code } }`. Every new code needs a frontend
  `ERROR_CODE_KEYS` entry and fr/en/ar strings.
- Never log or return secrets, passwords, tokens or full contact data.
