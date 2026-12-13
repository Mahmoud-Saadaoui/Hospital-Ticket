# Onboarding a new clinic

Step-by-step guide to bring up one clinic instance, from an empty server to the
hand-over. It details the checklist in `docs/PLAN.md` §9. Day-to-day operations
(backups, updates, logs, breaches) are in `docs/OPERATIONS.md`.

Write down every value you choose in the clinic's hand-over sheet (section 8),
except passwords and secrets, which go in the vendor's password manager only.

**Time needed:** about half a day, plus DNS propagation (up to 24 hours) and the
Google OAuth consent screen review if the clinic wants Google login.

Placeholders used below: `rdv.clinic.example` is the clinic's booking domain and
`clinic.example` is its sender email domain. Replace them everywhere.

---

## 0. Before you start

Collect from the clinic:

| Item | Example | Used in |
|---|---|---|
| Booking domain | `rdv.clinic.example` | DNS, `APP_ORIGIN`, Google OAuth |
| Sender address | `rdv@clinic.example` | SMTP, `EMAIL_FROM` |
| Clinic name in fr, en, ar | Clinique Lumière / Light Clinic / عيادة النور | setup, settings |
| Timezone (IANA) | `Africa/Tunis` | setup (cannot change later) |
| Default language | `fr` | setup |
| Logo (PNG or JPEG) | | settings |
| Contact phone, email, address | | settings |
| Privacy notice text, reviewed by the clinic | | settings |
| Opening hours and planned closures | | hours |
| Specialties, doctors and their weekly schedules | | admin pages |
| Staff members (name, username, specialty or "all") | | staff page |
| Name of the first admin | | setup |

Choose which version to install: the latest tag in `CHANGELOG.md` that has a
date (for example `v1.0.0`). Each clinic stays pinned to a tag.

## 1. Prerequisites

### 1.1 Server

A VPS, a PaaS that runs containers, or an on-premise server, with:

- Node.js 22 (if not using containers) and outbound HTTPS and SMTP.
- MongoDB 8 (the restore drill was recorded with 8.2) **as a replica set** (bookings use transactions). Either a
  single-node replica set on the server with a persistent volume, or MongoDB
  Atlas.
- A reverse proxy with HTTPS (for example Caddy). It must:
  - serve the frontend build (`frontend/dist`) at `https://rdv.clinic.example/`,
    with every unknown path falling back to `index.html`;
  - forward `https://rdv.clinic.example/api/*` to the backend **with the `/api`
    prefix removed** (the backend routes are `/auth`, `/health`, …);
  - set `X-Forwarded-For` and `X-Forwarded-Proto` (the backend trusts
    `TRUST_PROXY` hops, default 1).
- For the backup scripts: `mongodump`/`mongorestore` (MongoDB Database Tools
  100.x), `curl`, `sha256sum`.

The container layout (Dockerfiles, compose file) is owned by the product owner.
The commands below are written for a plain checkout; with containers, run each
`npm run …` inside the backend container (for example
`docker compose run --rm backend npm run migrate`).

### 1.2 DNS

At the clinic's DNS provider:

| Type | Name | Value |
|---|---|---|
| `A` (and `AAAA` if IPv6) | `rdv.clinic.example` | server IP |

Check before going further: `dig +short rdv.clinic.example` prints the server
IP. The reverse proxy then obtains the HTTPS certificate on its own.

### 1.3 Email sending: SMTP, SPF, DKIM, DMARC

Patients must receive the verification email to book, so email is required in
production even though the backend starts without it.

1. Get an SMTP account for the sender address from the clinic's mail provider
   or a transactional email service. Note host, port, username and password.
   Port 465 uses `EMAIL_SECURE=true`; port 587 (STARTTLS) uses
   `EMAIL_SECURE=false`.
2. On the **sender domain** (`clinic.example`), add the records the provider
   gives. Without them, emails land in spam or are refused.

| Record | Type | Name | Value (example, use the provider's) |
|---|---|---|---|
| SPF | `TXT` | `clinic.example` | `v=spf1 include:<provider-spf-domain> ~all` |
| DKIM | `TXT` or `CNAME` | `<selector>._domainkey.clinic.example` | the key or target the provider gives |
| DMARC | `TXT` | `_dmarc.clinic.example` | `v=DMARC1; p=none; rua=mailto:dmarc@clinic.example` |

   - A domain has **one** SPF record. If one exists, add the provider's
     `include:` to it instead of creating a second.
   - Start DMARC with `p=none`. After two weeks of clean reports, move to
     `p=quarantine`.
3. Check: send a test message from the provider's dashboard to a Gmail address,
   open it, choose "Show original", and confirm `SPF: PASS`, `DKIM: PASS`,
   `DMARC: PASS`.

### 1.4 Cloudinary (logo and doctor photos)

Optional: without it, the logo upload and doctor photos answer an error and the
clinic name is shown instead of a logo.

1. Create a Cloudinary account (or a sub-account for this clinic, so clinics do
   not share storage).
2. In the dashboard, copy **Cloud name**, **API key** and **API secret**. They go
   to `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
   Set all three or none; the backend refuses to start with only some of them.

### 1.5 Google OAuth client (Google login for patients)

Optional: without it, the Google button is hidden and patients use email and
password.

1. In Google Cloud Console, create a project for the clinic (or reuse the
   vendor's project with one client per clinic).
2. **APIs & Services → OAuth consent screen:** type *External*, app name = clinic
   name, support email, logo if wanted, authorized domain `clinic.example`, and
   the privacy policy URL `https://rdv.clinic.example/privacy`. Scopes: only
   `openid`, `email`, `profile`. Publish the app (status *In production*).
3. **APIs & Services → Credentials → Create credentials → OAuth client ID:**
   type *Web application*, **Authorized JavaScript origins** =
   `https://rdv.clinic.example` (exactly `APP_ORIGIN`, no path, no trailing
   slash). No redirect URI is needed.
4. Copy the **Client ID** (ends in `.apps.googleusercontent.com`) to
   `GOOGLE_CLIENT_ID`. It is public; the client secret is not used, do not
   store it.
5. If the reverse proxy sets a Content-Security-Policy on the frontend, allow
   `https://accounts.google.com/gsi/client` in `script-src` and
   `https://accounts.google.com/gsi/` in `frame-src`, `connect-src` and
   `style-src`.

## 2. Configuration

Start from `backend/.env.example`, which documents every variable. Put the file
where the backend reads it (`backend/.env`, or the container's environment),
readable only by the service account (`chmod 600`). Never commit it, never send
it by chat or email.

```bash
# Generate the token secret (48 random bytes):
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

| Variable | Value for production |
|---|---|
| `NODE_ENV` | `production` |
| `APP_ORIGIN` | `https://rdv.clinic.example` |
| `DATABASE_URI` | replica set URI, for example `mongodb://db:27017/clinic?replicaSet=rs0` or the Atlas `mongodb+srv://…` URI |
| `ACCESS_TOKEN_SECRET` | the generated value (at least 32 characters) |
| `TRUST_PROXY` | number of proxies in front of the backend (usually `1`) |
| `RUN_JOBS` | `true` on exactly one backend instance (no-show, reminders, email retry, retention) |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_SECURE`, `EMAIL_USER`, `EMAIL_PASSWORD` | from 1.3 |
| `EMAIL_FROM` | `rdv@clinic.example` (the domain with SPF, DKIM, DMARC) |
| `CLOUDINARY_*` | from 1.4, or empty |
| `GOOGLE_CLIENT_ID` | from 1.5, or empty |
| `LOG_LEVEL` | `info` |

The refresh tokens are random values stored hashed in the database; there is no
second JWT secret to set.

The configuration is validated at boot. A mistake stops the backend with the
names of the wrong variables (never their values), for example:

```
Invalid configuration:
  - APP_ORIGIN must be a comma-separated list of http(s) origins without a path
```

## 3. Install and migrate

```bash
git clone <repository> /srv/clinic && cd /srv/clinic
git checkout v1.0.0                      # the chosen tag
cd backend  && npm ci --omit=dev
cd ../frontend && npm ci && npm run build   # output: frontend/dist
cd ../backend && npm run migrate
```

`npm run migrate` prints each applied migration (`Applied 0001-baseline-indexes.`)
and is safe to run again. In production the backend refuses to start while a
migration is pending.

Start the backend (`npm start`, or the systemd unit or container), then check:

```bash
curl -s https://rdv.clinic.example/api/health
# {"status":"success","data":{"status":"ok","version":"1.0.0"}}
curl -s https://rdv.clinic.example/api/health/ready
# {"status":"success","data":{"status":"ready"}}
```

The `version` must equal the tag you checked out (without the `v`).

## 4. Setup command

Run once, in a terminal on the server:

```bash
cd /srv/clinic/backend
npm run setup -- --timezone Africa/Tunis --language fr \
  --clinic-name "Clinique Lumière" --admin-username admin --admin-name "Full Name"
```

- The admin password is asked with a hidden prompt (or read from
  `SETUP_ADMIN_PASSWORD`). It is never accepted as a flag and never printed.
  Give it to the clinic's admin in person or through a password manager.
- Missing options are asked interactively.
- **The timezone cannot be changed later.** Check it twice.
- Rerunning changes nothing and prints the current state, so a second run is a
  safe way to check the result.
- The specialty mode (single or multi) is not a setup option: it follows the
  number of active specialties.

## 5. In-app setup (admin)

Log in at `https://rdv.clinic.example/login` with the admin username. The
overview at `/admin` shows the **setup checklist**; work down it until every
item is ticked:

| Checklist item | Page | What to do |
|---|---|---|
| Clinic name and contact | `/admin/settings` | Name in the three languages, phone, email, address, sender name, cancellation cut-off, reminders. |
| Logo | `/admin/settings` | Upload the logo (needs Cloudinary). |
| Privacy notice text | `/admin/settings` | Paste the text the clinic reviewed. Patients accept it at registration. |
| Opening hours | `/admin/hours` | Weekly hours, then the planned closures (holidays). |
| At least one active specialty | `/admin/specialties` | Create the specialties. |
| Every active doctor has a weekly schedule | `/admin/doctors` | Create each doctor, then open their schedule and add the weekly slots and absences. |
| At least one active staff account | `/admin/staff` | Create the staff accounts, with one specialty or "all specialties" (reception). |

Also, if the clinic wants a second admin (recommended, so the clinic is not
locked out if one leaves): `/admin/admins`.

Admin and staff accounts are created only by `npm run setup` (the first admin)
and then from `/admin/admins` and `/admin/staff`. Never add the `admin` or
`staff` role to a patient account directly in the database: such an account has
no username, keeps an unverified email, a phone and a patient profile, and is
not a state the application produces or supports.

Then switch the interface to Arabic once and check that the pages read right to
left.

## 6. Acceptance test with the clinic

Do this with a clinic staff member watching, on the production instance.

1. **Patient:** open `https://rdv.clinic.example/register` in a private window,
   register with a real mailbox you can read, and accept the privacy notice.
2. **Email:** the verification email arrives within a minute and is not in
   spam. Open the link. (If nothing arrives: check `/admin/emails` and the
   backend logs, then the SMTP settings and the DNS records of 1.3.)
3. **Booking:** book a slot with a doctor. The ticket with its QR code is shown
   and the ticket email arrives.
4. **Staff:** log in as a staff member, scan the ticket at `/staff/scanner`
   (camera, USB scanner or typed code), mark the
   patient present, then complete the visit.
5. **Cancellation:** book a second slot as the patient and cancel it; the
   cancellation email arrives.
6. **Google login** (if configured): log in with a Google account on
   `/login`.
7. **Clean up:** delete the test patient account from `/profile` (it is
   anonymized), so it does not count in the clinic's statistics.

## 7. Operations before hand-over

- **Backups:** set up `deploy/ops.env` and the daily cron job, and run
  `deploy/backup.sh` once (`docs/OPERATIONS.md`, Backups).
- **Restore drill:** run `deploy/drill.sh` on the server, or restore the
  backup into a fresh database and check `/api/health/ready` and an admin login
  (`docs/OPERATIONS.md`, Restore drill). Write the date and result on the
  hand-over sheet.
- **Monitoring:** add `https://rdv.clinic.example/api/health/ready` to the
  uptime monitor, alerting when it does not answer 200 for 5 minutes.
- **Logs:** check that the backend logs reach the place named in
  `docs/OPERATIONS.md`, Logs.

## 8. Hand-over sheet

Give the clinic a copy, and keep one in the vendor's customer file.

| Item | Value |
|---|---|
| Clinic | |
| Booking URL | `https://rdv.clinic.example` |
| Installed version (tag) | `v…` (as shown by `/api/health` and in the admin footer) |
| Hosting (provider, server, region) | |
| Database (self-hosted or Atlas, region) | |
| Admin usernames | |
| Sender address and SMTP provider | |
| Cloudinary account | |
| Google OAuth project | |
| Backup location and retention | |
| Last restore drill (date, result) | |
| Monitoring URL | `https://rdv.clinic.example/api/health/ready` |
| Clinic data protection contact | |
| Vendor support contact | |
| Hosting provider support | |

The installed version is also visible to every admin at the bottom of each
page. Updates follow `docs/OPERATIONS.md`, Update, and are listed in
`CHANGELOG.md`.
