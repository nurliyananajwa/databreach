# Evaluation of RO2: 10 breach scenarios and 20 deadline times

Evidence for proposal Tables 2 and 25. All data is fictional and the database is thrown away after each run. Never point this at Supabase.

- `scenarios.json`: the 10 breaches and the results expected from proposal Table 24.
- `deadlines.csv`: the 20 awareness times (Malaysia time) and the due dates expected.
- `run.cjs`: runs both and compares them. `node supabase/tests/evaluation/run.cjs`, after `npm ci`. Needs Linux with PostgreSQL 16 and libfaketime.
- `results/`: the last run. `summary.txt`, one row per scenario, one row per time, and `all-checks.csv` with every single check.

The runner acts as signed-in users (Siti reports, Farid assesses and decides, Najwa approves), so the database's own access rules apply. It moves the database clock to test the alerts one minute before and one minute after each alert moment.

Not covered: the web pages, the live Supabase project and its 5-minute alert schedule (`pg_cron`), which can delay an alert by up to 5 minutes.
