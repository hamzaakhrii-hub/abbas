# Deploying Abbas Public School on Netlify

Everything runs on Netlify; no other hosting is needed.

| Part | Netlify feature |
|---|---|
| Website & portals (React) | Static hosting from `public/` |
| Backend API (`/api/*`) | Netlify Function `netlify/functions/api.mts`, which runs the same server code as `npm start` |
| Database & uploaded files | **Netlify Blobs** (store name `abbas-school`) |
| Hourly automation (fee reminders, homework, attendance alerts…) | Netlify **Scheduled Function** `netlify/functions/automation.mts` |

All settings are already in `netlify.toml`, so you don't need to type any build settings.

> ⚠️ **Don't use drag-and-drop ("Netlify Drop").** Drop uploads only static files, so the login portals, admissions and contact form would not work. Use one of the two methods below. Both build the backend function.

---

## Method 1 — GitHub + Netlify (recommended, no tools needed)

1. **Put the project on GitHub**
   - Sign in at github.com → **New repository** → name it `abbas-public-school` → **Create repository**.
   - On the new repository page, click **uploading an existing file**.
   - Unzip the project on your computer, open the `abbas-public-school` folder, select **everything inside it**, and drag it into the browser.
   - Click **Commit changes**.
2. **Connect it to Netlify**
   - Sign in at app.netlify.com → **Add new site → Import an existing project → GitHub**.
   - Choose the `abbas-public-school` repository.
   - Netlify reads `netlify.toml` and fills in Build command `npm run build` and Publish directory `public` → click **Deploy**.
3. Wait about 1–2 minutes for the build. Open the site link, e.g. `https://abbas-public-school.netlify.app`.
4. The first visit creates the database and demo data, so it takes a few seconds. Sign in at `/login` with `admin` / `Admin@2026`.

Every time you change files on GitHub, Netlify redeploys automatically.

## Method 2 — Netlify CLI from your computer

Requires Node.js 22 or newer.

```bash
cd abbas-public-school
npm install
npx netlify login            # opens the browser to sign in
npx netlify deploy --build --prod
```

The first time, the CLI asks whether to create a new site. Choose **Create & configure a new project**.

---

## After the first deploy

1. **Change all demo passwords** (Admin → Teachers/Students/Parents → reset password), or remove the demo data (see below).
2. **Admin → Settings:** add the school address, Google Maps embed link and social links. Phone and email are already set to 0346-1989803 and ra1991103@gmail.com.
3. **Admin → Gallery:** upload real school photos. A photo in the **Building** category becomes the homepage picture.
4. **Optional: custom domain.** Netlify → Site configuration → Domain management → Add a domain (e.g. `abbaspublicschool.edu.pk`). HTTPS is automatic.
5. **Check automation:** Netlify → Logs → Functions → `automation` shows the hourly runs. Admin → Automation shows the same history inside the app.

## Starting fresh (removing demo data)

The whole database is one blob. Delete it and the next visit starts again with fresh demo data:

```bash
npx netlify blobs:delete abbas-school db/abbas.sqlite
```

You can also delete it in the Netlify UI: **Site → Blobs → abbas-school**.

To launch **without** demo data, set the environment variable `SEED_DEMO_DATA=false`. Before going live, also remove the demo-account buttons from `frontend/src/pages/public/Login.tsx`.

## Try the Netlify setup locally

```bash
npm run preview:netlify      # http://localhost:8888 — same function code, Blobs stored in .netlify-preview/
```

## Good to know

- **Traffic:** this setup is designed for a school-sized site (staff, students and parents), not thousands of simultaneous users. Each change saves the database (about 1 MB) to Blobs, and every function instance checks for the latest version before answering.
- **Simultaneous changes:** if two people save changes at almost exactly the same moment on two different server instances, the later save can overwrite the earlier one. At school traffic levels this is rare. If the school grows a lot, move the database to MySQL or Postgres (README §7).
- **Upload size:** uploads are limited to about 3 MB per file by Netlify's request size limit (4.5 MB after encoding).
- **Free plan:** Netlify's free plan includes Functions, Scheduled Functions and Blobs, within monthly usage limits.
- **Sign-in:** sessions use secure cookies automatically because Netlify serves the site over HTTPS.
