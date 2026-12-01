# Abbas Public School — School Management System

**Learn Today, Lead Tomorrow** · Classes 1 to 10

This is a full-stack school website and management system. It includes a public website, online admissions, and secure role-based portals for **administrators, teachers, students and parents**. It also handles attendance, examinations and report cards, homework, fees, timetables, notifications and background automation.

---

## Deploy on Netlify

The project is ready for Netlify: website, backend API (a Netlify Function), database and uploads (Netlify Blobs), and hourly automation (a Scheduled Function). **Step-by-step guide: [DEPLOY-NETLIFY.md](DEPLOY-NETLIFY.md).** Short version: put the folder on GitHub → Netlify → Import from Git → Deploy.

## 1. Quick start

**Requirements:** Node.js **22.18 or newer** (`node -v`). No database server is needed to run it.

```bash
cd abbas-public-school
cp .env.example .env        # optional: adjust settings
npm start                   # http://localhost:3000
```

On first start the database is created, migrations run, and demo data is seeded. The demo sign-in details are printed in the console.

| Role    | Username  | Password       |
|---------|-----------|----------------|
| Admin   | `admin`   | `Admin@2026`   |
| Teacher | `teacher` | `Teacher@2026` |
| Student | `student` | `Student@2026` |
| Parent  | `parent`  | `Parent@2026`  |

All other demo accounts use `Demo@2026`. The login page also has one-click demo buttons. **Change or remove these accounts before real use** (see §10).

The built frontend (`public/assets`) is included in the project, so `npm start` works **without `npm install`**. Install the dev tools only when you want to change the frontend or run the browser tests:

```bash
npm install
npm run build          # rebuild React + Tailwind into public/assets
npm test               # 43 unit + API + Netlify-runtime tests
npm run preview:netlify  # run the Netlify setup locally on :8888
npm run test:e2e       # browser tests (needs: npm i -D playwright && npx playwright install chromium; server running)
```

| Script | What it does |
|---|---|
| `npm start` | Start the server (and the automation scheduler) |
| `npm run dev` | Start with auto-restart on server changes |
| `npm run build` | Build the frontend (`node scripts/build.mjs --watch` to watch) |
| `npm run migrate` | Apply pending database migrations |
| `npm run seed` | Seed demo data into an empty database |
| `npm run reset` | **Delete** the database and reseed demo data |
| `npm test` | Unit, integration and Netlify-runtime tests (Node’s built-in test runner) |
| `npm run preview:netlify` | Local copy of the Netlify deployment (static site + function + Blobs) |
| `npm run test:e2e` | Playwright browser tests: every page for every role, plus click-through flows |

---

## 2. What’s included

### Public website
- Top bar (phone, email, hours, social links) and a sticky nav with an animated **Classes** dropdown. On mobile the nav becomes a slide-down menu.
- **Hero** with a plain welcome message and a campus picture. Upload a real photo in Admin → Gallery under "Building" and it replaces the drawing automatically.
- A branded **loading screen** while the site starts, and a thin **progress bar** at the top whenever data is loading. Buttons show a spinner while saving, and lists show placeholder skeletons.
- **School figures** (students, teachers, classes, years) with icons. These can show configurable figures or live database counts (Admin → Settings).
- **Class 1–10 cards** with subjects and an "Explore Class" page for each class.
- Why Choose Us, Latest Notices (with a detail modal), and a Gallery (filterable, with a keyboard-navigable lightbox).
- Contact form (stored in Admin → Messages) and Google Maps (shown once a map embed link is configured).
- About, Academics, Notice Board (category filter and pagination), Privacy Policy and a 404 page.
- **Contact details are clearly labelled placeholders** (`[School phone number]` and so on). Real details can be set in Admin → Settings.

### Admissions
- Online form with client-side **and** server-side validation (the same rules are shared by both).
- Optional document upload (PDF/JPG/PNG, 3 MB). The server checks the file's real type from its contents, stores it privately, and never makes it public.
- A unique reference number (`APS-2026-XXXXXX`) is issued on submission and admins are notified.
- **Status tracking** requires both the reference number *and* the guardian's phone number. Only minimal details are returned.
- Admin workflow: Pending → Under review → Approved / Rejected (a reason is required to reject) → **Enrol**. Enrolment creates the student account and, optionally, a linked parent account.
- **Submitting a form never admits a student automatically.** Accounts are created only when an admin enrols an approved application.

### Admin dashboard
Statistics (students, teachers, classes, pending admissions, today's attendance, outstanding fees), simple summary tables (last 7 days' attendance, students per class, applications, fees collected), recent activity, plus:
Students · Teachers (with class/subject assignments and an "all classes" permission) · Parents (child links) · Admissions · Classes & Subjects · Attendance · Examinations & result sheets (publish/unpublish) · Marks entry · Homework · Study materials · Timetable (with conflict detection) · Fees (generate, record payments, discounts, receipts) · Reports & CSV export · Announcements · Messages · Gallery uploads · Automation · Activity (audit) log · Settings (school details, homepage stats, grading rules, attendance policy).

### Teacher portal
Dashboard (upcoming periods, classes with attendance not yet marked, work to grade, low-attendance students) · My Classes (rosters, student reports, feedback to parents) · Daily attendance with history · Homework (create, view submissions, grade) · Marks entry · Result sheets and report cards · Study materials · Timetable · Notices.
Teachers can only manage **their assigned classes and subjects** unless an admin grants extra permission.

### Student portal
Dashboard · Profile · Attendance (summary, month-by-month table, daily record) · Results (report cards, class position, printable) · Homework (submit or edit before grading; late submissions are flagged) · Timetable · Fees and payment history · Study material downloads · Notices.

### Parent portal
Child switcher for families with several children · attendance · results · homework · fees · teacher feedback · notices. Parents can only view **children linked to their account**.

### Automation (server-side scheduler, no browser needed)
| Job | What it does |
|---|---|
| Attendance | Recalculates percentages after every save (late counts as present; leave is excluded). Students below the configurable threshold are flagged and admins, the class teacher and parents are notified. A full re-scan also runs on schedule. |
| Examinations | Calculates totals, percentages, grades (configurable rules) and class positions with ties. Publishing notifies students and parents. Printable report cards. |
| Homework | Reminders for work due today/tomorrow, overdue notices to students and parents, and grading notifications. |
| Fees | Updates paid/partial/unpaid/overdue statuses, reminds families 3 days before the due date and weekly while overdue, and sends admins a daily overdue summary. |
| Admissions | Reference numbers, admin notification on new applications, status updates on decisions. |
| Timetable | Blocks teacher/class/room clashes when a period is saved (admins can override knowingly) and runs a scheduled conflict scan. |
| Notifications | In-app bell with unread count, read/unread toggles, mark-all-read and deep links. Checks for new items every 60 seconds. |

Jobs run every `SCHEDULER_INTERVAL_MINUTES` (default 60) and once at startup. They can also be run on demand from **Admin → Automation**, which shows the run history. Every job is **idempotent**: notifications use de-duplication keys, so repeated runs never spam anyone (this is covered by a test).

---

## 3. Technology choices — and what differs from the brief

The brief requested React + TypeScript + Tailwind + Framer Motion + Lucide + Recharts, with Express + MySQL. The build environment had **no network access for installing packages**, so this version uses only tools that were available. The brief allows this as long as the change is explained and the same functional requirements are kept:

| Requested | Used | Why / impact |
|---|---|---|
| React + TypeScript | ✅ React 19 + TypeScript | As requested |
| Tailwind CSS | ✅ Tailwind CSS v4 | As requested (custom design tokens in `frontend/src/styles.css`) |
| Lucide icons | ✅ Lucide via `react-icons/lu` | Same icon set, different package |
| Framer Motion | ⚠️ Not used — motion kept light | Gentle scroll fades, hover lifts, menu/modal/sidebar transitions, a loading screen, a progress bar and skeletons (`lib/motion.tsx` + CSS). Motion **respects `prefers-reduced-motion`**. |
| Recharts | ❌ Charts removed on request | Dashboards use plain tables and lists instead, which are easier to read at a glance. |
| Node.js + Express | ⚠️ Node.js with a small Express-style router (`server/lib/http.ts`) | Express was not installable. Routes, guards and JSON handling follow the same pattern as Express, so porting is mechanical. |
| MySQL | ⚠️ **SQLite** (built into Node 22) at runtime — stored in Netlify Blobs when deployed on Netlify — plus a **full MySQL 8 schema** in `database/schema.mysql.sql` | The app runs with zero setup. All SQL uses bound parameters through one data-access module (`server/db.ts`). See §7 for moving to MySQL. |
| Migrations / seed / tests | ✅ `server/migrations`, `server/seed.ts`, `node:test` + Playwright | As requested |

---

## 4. Project structure

```
abbas-public-school/
├─ server/                 Node.js backend (TypeScript, run natively by Node 22)
│  ├─ index.ts             entry point: migrations, demo seed, HTTP server, scheduler
│  ├─ app.ts               request pipeline: security headers, sessions, CSRF, JSON body, routing, static files
│  ├─ db.ts                SQLite connection, migration runner, prepared-statement helpers, transactions
│  ├─ seed.ts              realistic demo data (10 classes, 60 students, 12 teachers, exams, fees…)
│  ├─ migrations/          versioned schema migrations (SQL in TypeScript modules so they bundle on Netlify)
│  ├─ netlify.ts           runs the app inside a Netlify Function, with the database + uploads in Netlify Blobs
│  ├─ lib/                 http router, auth (scrypt, sessions, guards), security, audit, uploads, CSV
│  ├─ services/            business logic: attendance, results, fees, timetable, accounts/admissions, automation
│  └─ routes/              REST endpoints: public, auth, common, staff (admin+teacher), admin, portal
├─ shared/                 constants & validation shared by server and browser
├─ frontend/src/           React app (router, auth, UI kit, public site, dashboards)
├─ netlify/functions/      api.mts (all /api/* requests) and automation.mts (hourly schedule)
├─ netlify.toml            Netlify build, redirects and security headers
├─ public/                 built assets, images, index.html (served by the server)
├─ database/               MySQL 8 schema
├─ tests/                  unit + API integration tests
├─ scripts/                build.mjs (esbuild + Tailwind), e2e.mjs (Playwright), gen-images.mjs
├─ data/                   SQLite database (created at runtime)
└─ uploads/                private uploads (admission documents, study materials)
```

---

## 5. Security

- **Passwords:** scrypt with a random salt for every password, compared in constant time. They are never stored or returned in plain text. Unknown usernames take the same time to reject as wrong passwords.
- **Sessions:** a random 256-bit token in an `HttpOnly; SameSite=Strict` cookie (`Secure` when `COOKIE_SECURE=true`). Only a SHA-256 hash of the token is stored. Sessions are rotated on login, expire automatically, and are revoked on logout, deactivation, password reset or password change.
- **CSRF:** every authenticated change needs a per-session `X-CSRF-Token` header. All changes also require JSON bodies and a same-origin `Origin` / `Sec-Fetch-Site`.
- **Authorization:** checked on the server for every request, both by role and per record:
  - students → only their own records
  - parents → only linked children
  - teachers → only assigned classes/subjects (unless granted all-class access)
  - unpublished results are hidden from students and parents.
- **SQL injection:** every query uses bound parameters (`server/db.ts`). Nothing user-supplied is ever concatenated into SQL.
- **XSS:** React escapes all output (no `dangerouslySetInnerHTML`), plus a strict **Content-Security-Policy** (`script-src 'self'`), `X-Frame-Options: DENY`, `nosniff` and a Referrer-Policy.
- **Rate limiting:** login (per account+IP and per IP), admission submissions, contact form and status tracking.
- **Uploads:** size limits and an allow-list of types checked against the file's actual contents (not its extension). Files get random names; private files are stored outside `public/` and served only after a permission check.
- **Validation:** shared rules run in the browser for instant feedback and are always re-run on the server, backed up by database `CHECK`/`UNIQUE`/foreign-key constraints.
- **Audit log:** logins, failed logins, account changes, admissions decisions, marks entry, publishing, payments, exports, settings changes and more, with the user and IP (Admin → Activity Log).
- **CSV exports** neutralise spreadsheet-formula injection.
- No credentials appear in frontend code; configuration lives in `.env` (which is git-ignored).

---

## 6. Database

There are 30 tables (the 22 requested plus 8 supporting tables), linked by foreign keys, unique constraints, check constraints and indexes. Students, attendance, results, fees and assignments are always tied to the correct **student and academic session**.

```mermaid
erDiagram
  users ||--o| student_profiles : has
  users ||--o| teacher_profiles : has
  users ||--o| parent_profiles : has
  parent_profiles ||--o{ parent_student_links : links
  student_profiles ||--o{ parent_student_links : linked
  academic_sessions ||--o{ student_profiles : enrols
  classes ||--o{ student_profiles : contains
  classes ||--o{ class_subjects : teaches
  subjects ||--o{ class_subjects : in
  teacher_profiles ||--o{ teacher_assignments : assigned
  classes ||--o{ teacher_assignments : for
  student_profiles ||--o{ attendance_records : has
  student_profiles ||--o| attendance_summaries : summary
  classes ||--o{ examinations : sits
  examinations ||--o{ examination_results : produces
  student_profiles ||--o{ examination_results : scores
  classes ||--o{ assignments : gets
  assignments ||--o{ assignment_submissions : receives
  classes ||--o{ timetables : schedules
  student_profiles ||--o{ fee_records : billed
  fee_records ||--o{ fee_payments : paid_by
  admissions ||--o| student_profiles : becomes
  users ||--o{ notifications : receives
  users ||--o{ activity_logs : performs
```

Requested tables: `users, student_profiles, parent_profiles, teacher_profiles, parent_student_links, classes, subjects, class_subjects, teacher_assignments, admissions, attendance_records, examinations, examination_results, assignments, assignment_submissions, timetables, fee_records, fee_payments, announcements, notifications, academic_sessions, activity_logs`.
Supporting tables: `auth_sessions, attendance_summaries, study_materials, teacher_feedback, gallery_items, contact_messages, settings, job_runs`.

## 7. Switching to MySQL

`database/schema.mysql.sql` is the MySQL 8 version of the schema (utf8mb4, InnoDB, the same keys and constraints). It has **not** been executed against a MySQL server here, because none was available, so test it once on your server. To run the application itself on MySQL:

1. `npm install mysql2` and load the schema: `mysql -u root -p < database/schema.mysql.sql`.
2. Rewrite the four helpers in `server/db.ts` (`all`, `get`, `run`, `tx`) to use a `mysql2` pool. Every query in the app goes through these helpers.
3. Make the helpers and route handlers `async`. The router already awaits handlers.
4. Translate the handful of SQLite-specific expressions:
   - `datetime('now')` → `NOW()`
   - `date('now')` → `CURDATE()`
   - `INSERT OR IGNORE` → `INSERT IGNORE`
   - `ON CONFLICT … DO UPDATE` → `ON DUPLICATE KEY UPDATE`
   - `group_concat(x, '|')` → `GROUP_CONCAT(x SEPARATOR '|')`
   - `substr` → `SUBSTRING`
   - Searching `datetime('now'`, `OR IGNORE`, `ON CONFLICT` and `group_concat` finds them all.
5. Run `npm test`. The integration tests exercise every workflow end to end.

---

## 8. API overview (REST, JSON)

| Area | Endpoints |
|---|---|
| Public | `GET /api/public/site`, `/notices`, `/gallery`, `/classes/:grade` · `POST /api/public/admissions`, `/admissions/track`, `/contact` |
| Auth | `POST /api/auth/login`, `/logout`, `/change-password` · `GET /api/auth/me` |
| Common | `GET /api/notifications`, `POST /api/notifications/:id/read|unread`, `/read-all` · `GET /api/announcements`, `/timetable/me`, `/report-card`, `/materials/:id/download` |
| Staff (admin + teacher) | `/api/staff/classes`, `/classes/:id/students`, `/students/:id`, `/attendance`, `/attendance/history`, `/exams`, `/exams/:id/marks`, `/exams/:id/results`, `/assignments`, `/assignments/:id/submissions`, `/submissions/:id/grade`, `/materials`, `/feedback` |
| Admin | `/api/admin/overview`, `/students`, `/teachers`, `/parents`, `/classes`, `/subjects`, `/teacher-assignments`, `/admissions`, `/exams`, `/fees`, `/announcements`, `/timetable`, `/export/:type`, `/gallery`, `/settings`, `/activity`, `/messages`, `/automation` |
| Portals | `/api/teacher/overview` · `/api/student/overview|profile|attendance|results|assignments|fees|materials` · `/api/parent/children`, `/api/parent/children/:id/overview|attendance|results|assignments|fees|feedback` |

---

## 9. Testing (what was verified)

- **`npm test` — 43 tests, all passing.** They also include a simulation of Netlify with two separate function instances sharing one Blobs store: sessions work across instances, changes are shared, uploads survive a cold start, cross-site requests are blocked, and the scheduled automation runs. They cover:
  - Unit tests: grading boundaries, rank ties, attendance %, fee statuses, timetable overlaps, validation, password hashing, CSV escaping, dates.
  - Security: headers, cookie flags, CSRF, cross-origin blocking, non-JSON rejection, SQL-injection safety, login rate limiting, logout.
  - Access control for every role, including teacher scope and the admin "all classes" permission.
  - The full admission → approval → enrolment flow (including that no account exists before enrolment, and disguised uploads being rejected).
  - Attendance alerts, marks validation and publish notifications, homework submit/grade, fee payments and over-payment protection, duplicate-free fee generation, timetable clash detection, audience-targeted announcements, CSV exports, idempotent automation, password change, and audit coverage.
- **`npm run test:e2e` — Playwright, all passing**, both against `npm start` and against the local Netlify preview.
  - Signs in through the real login form as each role and visits all 61 pages (11 public, 22 admin, 10 teacher, 10 student, 8 parent), failing on any JavaScript error or failed API call.
  - Checks that each role is redirected away from other portals and that there is no horizontal overflow on a 390 px phone.
  - Clicks through real flows: admission form validation and submission, status tracking, teacher saving attendance and creating homework, student submitting homework, admin recording a payment, and admin publishing a notice that then appears on the public board.
- `tsc --noEmit` passes for the server, shared and test code (strict mode). The frontend is compiled by esbuild; it was **not** type-checked here because React type definitions weren't available offline. Run `npx tsc -p frontend` after `npm install` to check it.

---

## 10. Before going live

1. Replace the placeholders in **Admin → Settings**: phone, email, address, hours, social links, Google Maps embed and founded year. Switch the homepage stats to **Live**, or enter real figures.
2. Replace the illustrated gallery images with real photos (**Admin → Gallery**). Real photos make the biggest difference to how genuine the site feels. A photo uploaded under "Building" also becomes the homepage picture.
3. Remove the demo data: `npm run reset` with `SEED_DEMO_DATA=false`, then create the admin account (or keep `admin` and change its password immediately). Remove the demo buttons from `frontend/src/pages/public/Login.tsx` and rebuild.
4. Serve over HTTPS behind a reverse proxy (Nginx/Caddy), and set `COOKIE_SECURE=true` and `APP_ORIGIN=https://your-domain`.
5. Back up `data/abbas.db` and `uploads/` regularly (or move to MySQL as described in §7).
6. Have the privacy policy reviewed for the school.

**Known limitations:**
- Notifications are in-app only. Email/SMS delivery would need a provider; `server/lib/util.ts → notify()` is the single place to add it.
- Rate limiting is in-memory (fine for a single server process).
- Student homework submissions are text-based (teachers can upload files as study materials).
