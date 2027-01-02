# CampusOrbit: Campus Recruitment Management System

Role-based portal for campus placements: students, recruiters, the placement office and administrators.

## Features

- Four roles with separate dashboards: admin, placement officer, student, recruiter
- Registration, sign-in, password recovery and server-enforced role permissions
- Student academic records, verification and PDF resume management
- Company approval, job postings, recruitment drives and automatic eligibility checks
- Applications, shortlisting, aptitude / technical / HR rounds, offers and placement confirmation
- Notifications, announcements, analytics charts, CSV reports and an audit log
- Search, filters, sorting and pagination; responsive layout with motion and a 3D sign-in scene

## Tech stack

React, Vite, TypeScript, Tailwind CSS, Framer Motion, React Three Fiber, Recharts, Lucide · Node.js, Express, Mongoose/MongoDB, JWT, bcrypt.

## Setup

Requires Node.js 22+ and MongoDB.

```bash
git clone https://github.com/srnithinram2004-sketch/campus-recruitment-system.git
cd campus-recruitment-system
npm install
cp server/.env.example server/.env
```

Start a database, using **one** of these:

```bash
npm run db
```

Downloads and runs a local MongoDB (keep it running in its own terminal).

```bash
docker compose up -d
```

Or use your own server / Atlas cluster by setting `MONGODB_URI` in `server/.env`.

Then load demo data and start the app:

```bash
npm run seed
```

```bash
npm run dev
```

Open http://localhost:5173. Re-seeding erases the database: `npm run seed -- --reset`.

## Demo accounts

Password for all **local** demo data: `Demo@1234` (hosted databases use your `SEED_PASSWORD`).

| Role | Email |
|---|---|
| Admin | admin@crms.demo |
| Placement officer | officer@crms.demo |
| Student | student@crms.demo |
| Recruiter (Nimbus Cloud Labs) | recruiter@crms.demo |
| Recruiter (Vertex Analytics) | vertex@crms.demo |
| Recruiter (company awaiting approval) | lumen@crms.demo |

Demo data is for local use only. Never seed a public deployment.

## How recruitment flows

1. A recruiter posts a job (or staff create a drive). Recruiter postings wait for approval.
2. The placement office verifies student profiles and publishes the drive; eligible students are notified.
3. Students apply with a PDF resume. Eligibility checks CGPA, backlogs, department, batch and skills.
4. The recruiter or office shortlists, schedules aptitude, technical and HR rounds, and records results.
5. Selected candidates receive an offer; the student accepts or declines.
6. The office confirms the placement, which updates reports.

## Permissions

| Capability | Admin | Officer | Recruiter | Student |
|---|:-:|:-:|:-:|:-:|
| Users, settings, audit log | ✓ | | | |
| Students, companies, reports, announcements | ✓ | ✓ | | |
| Publish drives, confirm placements | ✓ | ✓ | | |
| Post jobs, process applicants, make offers | ✓ | ✓ | own company | |
| Apply, respond to offers, manage resume | | | | ✓ |

All rules are enforced by the API, not only hidden in the UI.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | API on :4000 and web on :5173 |
| `npm run build` | Type-check and build both |
| `npm start` | Serve the built app and API on one port |
| `npm test` | API integration tests. Uses `TEST_MONGODB_URI` (its `crms_test` database is wiped), or downloads a temporary MongoDB |

## Deployment

Vercel serves the frontend, Render runs the API, MongoDB Atlas stores data and GitHub is the source.
`vercel.json` proxies `/api/*` to Render, so the browser sees one origin and the session cookie stays first-party (`HttpOnly`, `Secure`, `SameSite=Strict`).

### 1. MongoDB Atlas
1. Create a free cluster at https://www.mongodb.com/atlas.
2. **Database Access:** add a user with a long random password and read/write access to the `crms` database.
3. **Network Access:** allow `0.0.0.0/0` (Render's free plan has no fixed outbound IP), so the password must be strong.
4. Copy the connection string and add the database name: `mongodb+srv://USER:PASSWORD@CLUSTER.mongodb.net/crms?retryWrites=true&w=majority`.

### 2. Render (API)
1. https://dashboard.render.com → **New → Blueprint** → select this repository. Render reads `render.yaml`.
2. Enter the values it asks for: `MONGODB_URI`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and for now your expected Vercel URL in `APP_URL` and `CLIENT_ORIGIN`.
3. Deploy, then open `https://<service>.onrender.com/api/health`. It should show `"database":"connected"`.

### 3. Vercel (web)
1. If your Render URL differs from `https://campus-recruitment-system-api.onrender.com`, change it in `vercel.json`, commit and push.
2. https://vercel.com/new → import this repository. Keep the root directory as the repository root and deploy.
3. Set `APP_URL` and `CLIENT_ORIGIN` on Render to the exact Vercel URL (no trailing slash) and redeploy the API.

### 4. Verify
Open the Vercel URL, sign in, refresh a deep link such as `/drives`, upload a resume as a student and download it again.

### Updating
Commit and push to `main` (or merge a pull request). GitHub Actions builds and tests it; Render deploys once checks pass. Vercel deploys on every push without waiting for checks; to gate it too, protect `main` and require the CI check before merging.
To roll back, use **Rollback** in Render and **Promote to Production** on an earlier Vercel deployment.

### Environment variables (Render)

| Variable | Required | Purpose |
|---|:-:|---|
| `NODE_ENV` | ✓ | `production` |
| `MONGODB_URI` | ✓ | Atlas connection string |
| `JWT_SECRET` | ✓ | Signs sessions; generated by the blueprint |
| `APP_URL` | ✓ | Vercel URL, used in reset links |
| `CLIENT_ORIGIN` | ✓ | Allowed browser origin(s), comma separated |
| `TRUST_PROXY` | | Reverse proxy count, default 1 |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | first run | Creates the first administrator (12+ character password). Remove afterwards. |
| `SMTP_URL`, `MAIL_FROM` | | Needed for password reset email |
| `COOKIE_SAMESITE` | | `none` only if the browser calls Render directly |

Vercel needs no variables. `VITE_API_URL` is only for direct cross-site calls.

### Demo data on a hosted database (optional)
Only for a demonstration, never with real student data. It **erases the database**. From your computer, with your own values:

```bash
MONGODB_URI='your-atlas-uri' SEED_PASSWORD='a-private-password' npm run seed -- --reset
```

### Things to know
- Render's free service sleeps when idle; the first request afterwards can take about a minute.
- Render's free plan restricts common SMTP ports. Check their current docs, and use a provider port they allow or a paid instance.
- Resumes are stored in MongoDB (up to 5 MB each), so Atlas storage limits apply.

## Layout

```
server/src   models, lib (auth, eligibility, helpers), routes, seed
server/test  integration tests
client/src   components (design system, table, forms, charts, 3D), pages, lib
```

## Limits

- Lists are filtered and paginated in the API process, which suits one college (thousands of records), not much larger.
- There is no email verification at sign-up; students must be verified by the office before applying.
