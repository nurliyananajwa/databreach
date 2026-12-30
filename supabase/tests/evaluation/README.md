# Evaluation: proposal Table 25

Evidence for proposal Tables 2 and 25. All data is fictional and the database is thrown away after each run. Never point this at Supabase.

- `scenarios.json`: the 10 breaches and the results expected from proposal Table 24.
- `deadlines.csv`: the 20 awareness times (Malaysia time) and the due dates expected.
- `guideline-examples.json`: the worked examples in the Commissioner's guideline (5.4 and 8.3), with the guideline's own answers. One known difference is recorded there.
- `run.cjs`: runs all three and compares them. `node supabase/tests/evaluation/run.cjs`, after `npm ci`. Needs Linux with PostgreSQL 16 and libfaketime.
- `results/`: the last run. `summary.txt`, one row per scenario, one row per time, and `all-checks.csv` with every single check. `web-pages.csv` holds the checks made by clicking through the pages.
- `web/table25.cjs`: inventory (8 data sets), access (every role, signed out, another organisation), notification (5 incidents against the official form), register and audit trail, and every page and saved report opened by each role that can see it. Results in `results/table25-checks.csv`; a FAIL there is a real gap, not a broken test.
- `web/seed-500.cjs` and `web/dashboard.cjs`: 500 incidents made through the system's own actions, then every figure on the pages against direct SQL, and the load times. Results in `dashboard-figures.csv` (and `-before-fix`) and `page-load-times.csv`. The copy returns at most 1,000 rows per request, like a hosted Supabase project by default.
- `web/dashboard.cjs layout` opens every page of every role at five sizes and looks for sideways scrolling, cut-off text and text too faint on its background (an estimate where the background is a gradient). Results in `page-layout.csv`. `lists` checks only the Incidents list, the incident page and My reports.
- `web/run.sh` runs all of it; `GROUPS_TO_RUN="table25"` picks one of `scenarios`, `table25`, `dashboard`.
- `web/web.cjs`: the RO2 scenarios and times on the real pages. `bash supabase/tests/evaluation/web/run.sh` starts a temporary PostgreSQL with Supabase Auth and PostgREST, builds the app and clicks through it with Playwright. `PARTS=A` runs only the scenarios and access checks, `B` the times, `C` the alerts. It writes to `/tmp/pdpa-web`.

The runner acts as signed-in users (Siti reports, Farid assesses and decides, Najwa approves), so the database's own access rules apply. It moves the database clock to test the alerts one minute before and one minute after each alert moment.

Not covered: Google sign-in, and the pages of the deployed site. The live alert job runs every 5 minutes (`pg_cron`), so a live alert can appear up to 5 minutes late.
