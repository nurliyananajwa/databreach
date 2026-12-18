# PDPA Breach Response Tracker

A web-based personal data inventory and breach response system for Malaysian SMEs.
It helps a small business know where its personal data is kept, respond to a data
breach within the 72-hour notification window of the Personal Data Protection Act,
and keep a record of every decision.

IMS568 Capstone, Faculty of Information Science, UiTM Puncak Perdana.

> All businesses, people and data in this project are fictional. The system stores
> metadata about personal data (field names, not real records). It suggests and
> explains; a person always decides. It never gives legal advice and never sends
> notifications itself.

## Status

| Sprint | Work | Status |
|---|---|---|
| 1 | Database, sign-in, roles, security rules (RLS), users, audit log | Done |
| – | Landing page (breach story animation), sign-in page and app design in one lilac theme (later replaced), Next.js 16 | Done |
| – | Interactive dashboard: search (Ctrl + K), live updates, How it works tour, deadline timeline | Done |
| – | Account menu and Settings (change your own name) | Done |
| 2 | Data inventory: list with views (All, Sensitive, No owner, Archived), add and edit data sets and their fields, version history, archive and restore; Manager read-only | Done |
| – | Folder tabs show views inside each page; Home says all clear once and lists what needs attention; transitions (slide between tabs, fade between pages, small pops); phone layout | Done |
| 3 | Incidents: report a breach (with type), incident list and page, exposure, assessment, decision, deadlines, history; an out-of-date decision switches deadlines back on | Done |
| – | Galaxy glass look: night-sky header with a radar on Home, liquid-glass menu and folder tabs, Geist font; the landing page is switched off (`/` goes to sign-in) | Done |
| 4 | Tasks, notices with Manager approval (drafted, approved, recorded as sent), closing an incident, Approvals and Tasks pages, breach register with CSV | Done |
| 5 | Reports, testing, deployment | Reports implemented; QA in progress; deployment pending |

The current fictional demo organisation is **Teras Payroll Solutions Sdn Bhd**.
Earlier archived HTML mockups used a clinic scenario; those are historical designs,
not the current live demo data.

Pages for later sprints show a "Coming in Sprint N" card.

## Who uses it

| Role | Can do |
|---|---|
| Staff | Report a breach, see their own reports and tasks |
| Compliance Officer (`dp_lead`) | Data inventory, incidents, assessment, decisions, tasks, register, reports |
| Manager | Everything the officer sees, plus approving notice drafts, users and the audit log |

People join only by invitation from a manager. A page a role may not use answers
"not found", so its existence is not revealed.

## Tech

- **Next.js 16** (App Router, TypeScript, Turbopack) and **React 19**
- **Supabase**: PostgreSQL with row-level security, Auth, Vault, pg_cron
- **Tailwind CSS 4** and plain CSS for the custom design
- Fonts: Fraunces (headings and big numbers) and Manrope (everything else)
- **Theme:** all brand colours and fonts are CSS variables in `app/globals.css`, so a
  new colour scheme is a change in one place

## Run it on your laptop

You need [Node.js 20.9 or newer](https://nodejs.org). Check with `node -v`.

```bash
git clone https://github.com/nurliyananajwa/databreach.git
cd databreach
npm install
```

Put the `.env.local` file in the `databreach` folder (the same folder as
`package.json`). `.env.example` lists the values it needs. Never commit `.env.local`.

```bash
npm run dev
```

Open http://localhost:3000. Invited people sign in with Google. On a test setup (`DEV_LOGIN=true`) the page also shows email sign-in and a demo card for Staff, Compliance Officer or Manager.

### Commands

| Command | What it does |
|---|---|
| `npm run dev` | Runs the app on your laptop, reloading as you edit |
| `npm run build` | Builds the app the way the live site runs it |
| `npm start` | Runs the built app (after `npm run build`) |
| `npm run typecheck` | Checks the TypeScript for errors |
| `npm run test:unit` | Runs report-helper, notice-summary, report filtering and CSV regression tests without Supabase |
| `npm run db:test` | Runs the database test suite on a local PostgreSQL (see `supabase/README.md`) |

### Settings (`.env.local`)

| Name | What it is |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | The Supabase project address |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The public key; safe in the browser because RLS protects the data |
| `DEV_LOGIN`, `DEV_TEST_PASSWORD` | Test sign-in for local work. Leave empty on the live site; it is also forced off there |
| `GOOGLE_SIGN_IN` | Set to `true` once Google sign-in is set up in Supabase |

## Project structure

```
app/
  page.tsx                 Landing page
  sign-in/                 Sign-in page and demo account selection
  not-invited/             Shown to a signed-in account nobody invited
  auth/callback/           Google sign-in returns here
  (app)/                   Everything behind sign-in
    layout.tsx             Top bar, menu, bell; the shared frame
    hub.css                The app's design (header, tabs, cards)
    settings/              Your own profile (change your name)
    home/                  Dashboard for each role
    users/                 Invite people, change roles (Manager)
    inventory/             Data inventory: list, new data set, one data set with its history
    loading.tsx            Placeholder header and cards while a page loads
    not-found.tsx          Page not found (also shown for pages outside your role)
    notifications/         Alerts for the signed-in person
    reports/ …             Other pages, filled in sprint by sprint
  globals.css              The theme (brand colours, fonts) and base styles for every page
components/
  app/                     Top menu, account menu, page header, folder tabs, bell, search, tour
  app/Motion.tsx           Page and tab transitions (slide between tabs, fade between pages)
  app/hub/                 Dashboard parts: cards, icons, count-up numbers, loading bar
  landing/                 Landing page: the breach story animation and its styles
lib/
  auth.ts                  Who is signed in; page guards (requirePage)
  roles.ts                 The one list that drives both the menu and the page guards
  names.ts                 First name for greetings (skips titles like Dr. or Puan)
  activity.ts              Plain-English lines for the activity log
  inventory.ts             Field categories and the check that refuses real values as field names
  supabase/                Database client and settings check
proxy.ts                   Refreshes the session; sends signed-out visitors to sign-in
supabase/
  migrations/              Every database change, in order
  tests/                   Database test suite (local only)
mockups/                   Design mockups kept for the record (not part of the app)
```

## Security in short

- **Two locks on every page:** `proxy.ts` sends signed-out visitors to sign-in, and
  every page checks the person's role itself (`requirePage` in `lib/auth.ts`).
- **The database checks again:** row-level security on all 17 tables; every action
  is a database function that checks the caller's role. Signed-out visitors can read nothing.
- **Encrypted text:** incident descriptions and containment notes are stored
  encrypted (pgcrypto), with the key in Supabase Vault.
- **Locked history:** the audit log, decisions and inventory versions can only be
  added to, never edited; incidents are kept for 2 years after closing.
- **Tested:** 122 database tests, including attacks by each role (see `supabase/README.md`).

## Before going live (Sprint 5)

- Switch on Google sign-in and set `GOOGLE_SIGN_IN=true`.
- Leave `DEV_LOGIN` empty, and delete the test accounts or turn off password sign-in in Supabase.
- Deploy on Vercel with the two `NEXT_PUBLIC_SUPABASE_*` settings.

See `supabase/README.md` for the database design and its tests.

## Experimental local Python AI report helper

This branch uses a standard-library multinomial Naive Bayes classifier on binary word features, with Malay/English normalization and 154 existing fictional examples. It is an advisory classifier, not a chatbot or generative AI. It abstains when evidence is insufficient or ambiguous; even confident suggestions may be wrong. Data-set names still use the existing browser matching. No model input is stored, logged intentionally or sent to a third-party AI API; the report itself still follows the normal Supabase workflow after explicit submission. Avoid including real personal data.

**Install Python 3.12 or newer**, check `python --version`, then evaluate locally:

```bash
python -B nlp/evaluate.py
```

Set `PYTHON_NLP=true` in your local `.env.local` and restart `npm run dev`. If your Python executable is not on PATH, set `PYTHON_NLP_COMMAND` to its executable path. The helper remains disabled by default, in production builds and on Vercel. The experimental feature runs only in local development; bind the server to localhost for testing. It uses a bounded child process with no shell, read-only synthetic data and a four-second timeout. A user can still report manually if Python is unavailable. No changes to the database schema or the 72-hour workflow.

The 35 synthetic evaluation descriptions are separate from training. Run the script to produce per-category counts, suggestion precision, coverage and abstentions. These small artificial results are not evidence of real-world accuracy; independent, de-identified SME examples and supervised UAT are still needed before considering production adoption.
