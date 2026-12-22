// Evaluation of RO2 (proposal Tables 2 and 25). LOCAL ONLY, fictional data.
//   node supabase/tests/evaluation/run.cjs [folder for the results]
// Starts a throwaway PostgreSQL 16, applies every migration, then:
//   A. runs the 10 breach scenarios as the Compliance Officer and compares each
//      of the six criteria and the suggestion with scenarios.json;
//   B. runs the 20 awareness times and compares every due date and alert with
//      deadlines.csv. The database clock is moved with libfaketime, so alerts
//      are tested at the real moments, not by changing the stored dates;
//   C. runs the guideline's own worked examples (guideline-examples.json).
// Needs PostgreSQL 16 and libfaketime (Ubuntu: apt install postgresql-16 libfaketime).
// PostgreSQL will not run as root; as root, the script uses the postgres user.
const { spawnSync, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const here = __dirname;
const root = path.resolve(here, "../../..");
const migrations = process.env.MIGRATIONS_DIR || path.join(root, "supabase/migrations");
const outDir = path.resolve(process.argv[2] || path.join(here, "results"));
const BIN = process.env.PG_BIN || "/usr/lib/postgresql/16/bin";
const FAKETIME = process.env.FAKETIME_LIB || "/usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1";
const PORT = process.env.EVAL_PORT || "54331";

// ---------------------------------------------------------------- the app's own time functions
const built = fs.mkdtempSync(path.join(os.tmpdir(), "pdpa-eval-lib-"));
execFileSync(process.execPath, [require.resolve("typescript/bin/tsc", { paths: [root] }), "lib/incidents.ts", "lib/notices.ts",
  "--module", "commonjs", "--moduleResolution", "node", "--target", "ES2022", "--skipLibCheck", "--outDir", built], { cwd: root, stdio: "inherit" });
const { klDateTime } = require(path.join(built, "incidents.js"));
const { fromKlInput } = require(path.join(built, "notices.js"));

// ---------------------------------------------------------------- throwaway database with a movable clock
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pdpa-eval-pg-"));
const clockFile = path.join(dir, "clock");
fs.writeFileSync(clockFile, "+0\n");
const asRoot = process.getuid() === 0;
if (asRoot) execFileSync("chown", ["-R", "postgres", dir]);
fs.chmodSync(clockFile, 0o644);
function server(cmd) {
  const r = asRoot ? spawnSync("su", ["postgres", "-c", cmd], { encoding: "utf8", stdio: ["ignore", "ignore", "pipe"] })
    : spawnSync("sh", ["-c", cmd], { encoding: "utf8", stdio: ["ignore", "ignore", "pipe"] });
  if (r.status !== 0) throw new Error(r.stderr);
}
const lit = (v) => v === null ? "null" : typeof v === "boolean" || typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
function psql(db, args, input) {
  const r = spawnSync("psql", ["-h", dir, "-p", PORT, "-U", "postgres", "-d", db, "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", ...args], { encoding: "utf8", input });
  if (r.status !== 0) throw new Error(r.stderr.trim());
  return r.stdout.trim();
}
const sql = (q) => psql("pdpa", [], q);
const json = (q) => JSON.parse(sql(`select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (${q}) x`));
/** Runs a statement as a signed-in user, with that user's rights only. */
const as = (email, q) => sql(`begin;\nselect set_config('request.jwt.claims', (select jsonb_build_object('sub', id, 'email', email, 'role', 'authenticated')::text from auth.users where email = ${lit(email)}), true) \\g /dev/null\nset local role authenticated;\n${q};\ncommit;`);
const FARID = "farid.lead@example.test", SITI = "siti.staff@example.test", NAJWA = "najwa.manager@example.test";

/** Moves the database clock to a moment (milliseconds). It keeps ticking from there. */
function setClock(ms) {
  const offset = Math.round((ms - Date.now()) / 1000);
  fs.writeFileSync(clockFile, `${offset < 0 ? "" : "+"}${offset}\n`);
  const got = Number(sql("select extract(epoch from now()) * 1000"));
  if (Math.abs(got - ms) > 5000) throw new Error(`The database clock did not move: wanted ${new Date(ms).toISOString()}, got ${new Date(got).toISOString()}`);
}

// ---------------------------------------------------------------- results
const checks = [];
function check(part, n, what, expected, actual) {
  const e = String(expected), a = String(actual);
  checks.push({ part, case: n, check: what, expected: e, actual: a, result: e === a ? "PASS" : "FAIL" });
  return e === a;
}
/** Runs one case. If the system refuses a step, that is a failed check, not a crash. */
function attempt(part, n, steps) {
  let outcome = "yes";
  try { steps(); } catch (e) { outcome = e.message.split("\n")[0]; }
  check(part, n, "Every step was accepted", "yes", outcome);
}
const CODES = ["SCALE_1000", "SENSITIVE_DATA", "FINANCIAL_LOSS", "IDENTITY_FRAUD", "PHYSICAL_PROPERTY", "ILLEGAL_MISUSE"];
const MIN = 60_000, HOUR = 60 * MIN;
// Independent of the app's code: a written Malaysian time to a moment, and back.
const at = (kl) => Date.parse(`${kl.replace(" ", "T")}:00+08:00`);
const kl = (v) => new Date(new Date(v).getTime() + 8 * HOUR).toISOString().slice(0, 16).replace("T", " ");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const onScreen = (k) => `${Number(k.slice(8, 10))} ${MONTHS[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}, ${k.slice(11)}`;

function assessAndDecide(id, people, fieldIds, judgements, want) {
  as(FARID, `select public.confirm_exposure(${lit(id)}, array[${fieldIds.map(lit).join(",")}]::uuid[], ${people})`);
  as(FARID, `select count(*) from public.run_assessment(${lit(id)}, ${lit(JSON.stringify(judgements))}::jsonb)`);
  const d = want ?? JSON.parse(as(FARID, `select jsonb_build_object('c', notify_commissioner, 's', notify_subjects) from public.suggested_decision(${lit(id)})`));
  as(FARID, `select public.record_decision(${lit(id)}, ${d.c}, ${d.s}, 'Decision recorded for the evaluation.')`);
}
function sendNotice(id, recipient, sentMs) {
  const n = as(FARID, `select public.save_notification_draft(${lit(id)}, ${lit(recipient)}, '{"description":"Fictional notice"}')`);
  if (recipient === "commissioner") {
    as(FARID, `select public.submit_notification(${lit(n)})`);
    as(NAJWA, `select public.approve_notification(${lit(n)})`);
  }
  return () => as(FARID, `select public.record_notification_sent(${lit(n)}, ${lit(new Date(sentMs).toISOString())}, 'Email')`);
}
const report = (who, title, awareIso, sets, type) => as(who,
  `select public.report_incident(${lit(title)}, 'Fictional breach for the evaluation.', ${lit(awareIso)}, array[${sets.map(lit).join(",")}]::uuid[], ${lit(type)})`);

function run() {
  const versions = { postgres: sql("show server_version"), node: process.version,
    commit: execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8" }).trim(),
    migrations: fs.readdirSync(migrations).filter((f) => f.endsWith(".sql")).length };
  for (const u of [NAJWA, FARID, SITI]) as(u, "select public.claim_invitation()");

  // ================================================================ A. ten scenarios
  const { dataSets, scenarios } = JSON.parse(fs.readFileSync(path.join(here, "scenarios.json"), "utf8"));
  const setId = {}, fieldId = {};
  for (const [name, fields] of Object.entries(dataSets)) {
    setId[name] = as(FARID, `select public.save_data_set(null, ${lit(name)}, 'Office system', 'HR team', 'Fictional', '7 years', null, null, 100, ${lit(JSON.stringify(fields.map(([f, c]) => ({ name: f, category: c }))))}::jsonb)`);
    for (const f of json(`select id, field_name from public.data_fields where data_set_id = ${lit(setId[name])}`)) fieldId[`${name}/${f.field_name}`] = f.id;
  }
  const scenarioRows = [];
  for (const s of scenarios) attempt("A", s.n, () => {
    const sets = Object.keys(s.exposed);
    const id = report(SITI, s.title, new Date(Date.now() - HOUR).toISOString(), sets.map((x) => setId[x]), s.type);
    assessAndDecide(id, s.people, sets.flatMap((x) => s.exposed[x].map((f) => fieldId[`${x}/${f}`])), {
      PHYSICAL_PROPERTY: { answer: s.physical[0], reason: s.physical[1] }, ILLEGAL_MISUSE: { answer: s.misuse[0], reason: s.misuse[1] } });
    const got = json(`select c.code, a.result, a.reason, a.input_used, c.guideline_version from public.assessments a join public.criteria c on c.id = a.criterion_id where a.incident_id = ${lit(id)}`);
    const by = Object.fromEntries(got.map((g) => [g.code, g]));
    for (const c of CODES) check("A", s.n, c, s.expected.met.includes(c) ? "met" : "not_met", by[c]?.result ?? "missing");
    check("A", s.n, "Every result shows its reason, input and guideline version", 6, got.filter((g) => g.reason?.trim() && g.input_used && g.guideline_version).length);
    const d = json(`select suggested_commissioner c, suggested_subjects s from public.decisions where incident_id = ${lit(id)}`)[0];
    const suggestion = d.s ? (d.c ? "both" : "people only") : d.c ? "commissioner" : "register";
    check("A", s.n, "Suggested decision", s.expected.suggestion, suggestion);
    const need = s.expected.suggestion;
    const want = { commissioner_72h: need === "register" ? "not_required" : "open", subjects_7d: need === "both" ? "open" : "not_required", followup_30d: need === "register" ? "not_required" : "open" };
    const dl = Object.fromEntries(json(`select type, status from public.deadlines where incident_id = ${lit(id)}`).map((x) => [x.type, x.status]));
    for (const t of Object.keys(want)) check("A", s.n, `Deadline ${t} after the decision`, want[t], dl[t]);
    scenarioRows.push({ n: s.n, title: s.title, people: s.people, exposed: sets.map((x) => s.exposed[x].join(", ")).join(", "),
      expected_met: s.expected.met.join(" ") || "none", actual_met: CODES.filter((c) => by[c]?.result === "met").join(" ") || "none",
      expected_suggestion: s.expected.suggestion, actual_suggestion: suggestion });
  });

  // ================================================================ B. twenty awareness times
  const [head, ...lines] = fs.readFileSync(path.join(here, "deadlines.csv"), "utf8").trim().split("\n");
  const cols = head.split(",");
  const times = lines.map((l) => Object.fromEntries(l.split(",").map((v, i) => [cols[i], v])));
  const personOf = Object.fromEntries(json("select id, email from auth.users").map((u) => [u.id, u.email]));
  const due = (id, type) => json(`select due_at, provisional, status from public.deadlines where incident_id = ${lit(id)} and type = ${lit(type)}`)[0];
  const alertsNow = (id, type) => {
    sql("select private.generate_alerts()");
    return json(`select a.level, a.user_id from public.alerts a join public.deadlines d on d.id = a.deadline_id where a.incident_id = ${lit(id)} and d.type = ${lit(type)}`)
      .map((a) => `${a.level}:${personOf[a.user_id].split(".")[0]}`).sort().join(" ") || "none";
  };
  // One minute before and one minute after each of the three moments. Alerts are
  // kept, so each line lists everything sent so far.
  function alertChecks(n, id, type, dueMs) {
    const steps = [
      ["24 h 1 min before", -24 * HOUR - MIN, "none"], ["23 h 59 min before", -24 * HOUR + MIN, "info:farid"],
      ["6 h 1 min before", -6 * HOUR - MIN, "info:farid"], ["5 h 59 min before", -6 * HOUR + MIN, "info:farid warning:farid"],
      ["1 min before", -MIN, "info:farid warning:farid"], ["1 min after", MIN, "info:farid overdue:farid overdue:najwa warning:farid"]];
    for (const [label, delta, want] of steps) { setClock(dueMs + delta); check("B", n, `Alerts ${type}, ${label}`, want, alertsNow(id, type)); }
  }
  const allFields = [fieldId["Staff records/IC number"], fieldId["Staff records/Home address"]];
  const no = { answer: false, reason: "Not relevant to this timing test." };
  const deadlineRows = [];
  for (const t of times) attempt("B", Number(t.n), () => {
    const n = Number(t.n), aware = at(t.aware), sent = at(t.commissioner_sent);
    const typed = fromKlInput(t.aware.replace(" ", "T")).toISOString(); // the app's own conversion of a typed time
    // Incident 1: nobody sends anything, so the 72-hour alerts must go out.
    setClock(aware + HOUR);
    const a = report(SITI, `Time ${n} (no notice sent)`, typed, [setId["Staff records"]], "other");
    const c72 = due(a, "commissioner_72h"), p7 = due(a, "subjects_7d");
    check("B", n, "Commissioner due (72 hours)", t.due_72h, kl(c72.due_at));
    check("B", n, "People affected, provisional", `${t.provisional_7d} provisional`, `${kl(p7.due_at)}${p7.provisional ? " provisional" : ""}`);
    check("B", n, "Commissioner due, as the app shows it", onScreen(t.due_72h), klDateTime.format(new Date(c72.due_at)));
    alertChecks(n, a, "commissioner_72h", at(t.due_72h));

    // Incident 2: the Commissioner notice is sent, which starts the 7 and 30 days.
    setClock(aware + 5 * MIN);
    const b = report(SITI, `Time ${n} (notice sent)`, typed, [setId["Staff records"]], "other");
    assessAndDecide(b, 10, allFields, { PHYSICAL_PROPERTY: no, ILLEGAL_MISUSE: no }, { c: true, s: true });
    const record = sendNotice(b, "commissioner", sent);
    setClock(sent + 20_000);
    record();
    const m72 = due(b, "commissioner_72h"), d7 = due(b, "subjects_7d"), d30 = due(b, "followup_30d");
    check("B", n, "Commissioner notice sent in time", "met", m72.status);
    check("B", n, "People affected due (7 days)", `${t.due_7d} final`, `${kl(d7.due_at)}${d7.provisional ? " provisional" : " final"}`);
    check("B", n, "Extra information due (30 days)", `${t.due_30d} final`, `${kl(d30.due_at)}${d30.provisional ? " provisional" : " final"}`);
    check("B", n, "People affected due, as the app shows it", onScreen(t.due_7d), klDateTime.format(new Date(d7.due_at)));
    check("B", n, "Extra information due, as the app shows it", onScreen(t.due_30d), klDateTime.format(new Date(d30.due_at)));
    alertChecks(n, b, "subjects_7d", at(t.due_7d));
    alertChecks(n, b, "followup_30d", at(t.due_30d));
    deadlineRows.push({ n, covers: t.covers, aware: t.aware, expected_72h: t.due_72h, actual_72h: kl(c72.due_at), commissioner_sent: t.commissioner_sent,
      expected_7d: t.due_7d, actual_7d: kl(d7.due_at), expected_30d: t.due_30d, actual_30d: kl(d30.due_at) });
  });

  // ================================================================ C. the guideline's own examples
  setClock(Date.now());
  const { examples } = JSON.parse(fs.readFileSync(path.join(here, "guideline-examples.json"), "utf8"));
  const exampleRows = [], yes = (v) => v === undefined ? "not stated" : v ? "yes" : "no";
  for (const x of examples) attempt("C", x.n, () => {
    const set = as(FARID, `select public.save_data_set(null, ${lit(`Guideline example ${x.n}`)}, 'Office system', 'HR team', 'Fictional', '7 years', null, null, 100, ${lit(JSON.stringify(x.fields.map(([name, category]) => ({ name, category }))))}::jsonb)`);
    const fields = json(`select id from public.data_fields where data_set_id = ${lit(set)}`).map((f) => f.id);
    const id = report(SITI, x.example.slice(0, 100), new Date(Date.now() - HOUR).toISOString(), [set], "other");
    const answer = { answer: false, reason: "Only the automatic rules are being compared." };
    // The decision recorded is the guideline's answer, so a difference also shows that the officer can overrule the suggestion.
    const decide = x.knownDifference ? { c: x.commissioner, s: x.subjects } : undefined;
    assessAndDecide(id, x.people, fields, { PHYSICAL_PROPERTY: answer, ILLEGAL_MISUSE: answer }, decide);
    const d = json(`select suggested_commissioner c, suggested_subjects s, notify_commissioner nc, notify_subjects ns from public.decisions where incident_id = ${lit(id)}`)[0];
    const same = (x.commissioner === undefined || x.commissioner === d.c) && (x.subjects === undefined || x.subjects === d.s);
    check("C", x.n, x.knownDifference ? "Known difference from the guideline is still there" : "Suggestion agrees with the guideline", x.knownDifference ? "no" : "yes", same ? "yes" : "no");
    if (x.knownDifference) check("C", x.n, "The officer can record the guideline's answer", `${x.commissioner} ${x.subjects}`, `${d.nc} ${d.ns}`);
    exampleRows.push({ n: x.n, clause: x.clause, example: x.example, guideline_commissioner: yes(x.commissioner), system_commissioner: yes(d.c),
      guideline_people: yes(x.subjects), system_people: yes(d.s), agrees: same ? "yes" : "no", note: x.knownDifference || "" });
  });

  // ---------------------------------------------------------------- write the results
  const csv = (rows) => [Object.keys(rows[0]).join(","), ...rows.map((r) => Object.values(r).map((v) => /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v).join(","))].join("\n") + "\n";
  const wrong = (part, row) => checks.some((c) => c.part === part && c.case === row.n && c.result === "FAIL");
  const mark = (part, rows) => rows.map((r) => ({ ...r, all_checks: wrong(part, r) ? "FAIL" : "PASS" }));
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "scenarios.csv"), csv(mark("A", scenarioRows)));
  fs.writeFileSync(path.join(outDir, "deadlines.csv"), csv(mark("B", deadlineRows)));
  fs.writeFileSync(path.join(outDir, "guideline-examples.csv"), csv(exampleRows));
  fs.writeFileSync(path.join(outDir, "all-checks.csv"), csv(checks));
  const tally = (f) => { const c = checks.filter(f); return `${c.filter((x) => x.result === "PASS").length} of ${c.length}`; };
  const summary = [
    `Run on ${new Date().toISOString()} (code ${versions.commit}, ${versions.migrations} migrations, PostgreSQL ${versions.postgres}, Node ${versions.node}, server time zone ${process.env.TZ || "system"})`,
    `Scenarios fully correct: ${scenarioRows.filter((r) => !wrong("A", r)).length} of ${scenarios.length}`,
    `  criteria matching: ${tally((c) => c.part === "A" && CODES.includes(c.check))}`,
    `  suggested decisions matching: ${tally((c) => c.check === "Suggested decision")}`,
    `Awareness times fully correct: ${deadlineRows.filter((r) => !wrong("B", r)).length} of ${times.length}`,
    `  due dates matching: ${tally((c) => c.part === "B" && / due \(|provisional/.test(c.check))}`,
    `  due dates shown correctly: ${tally((c) => /as the app shows it/.test(c.check))}`,
    `  alert moments correct: ${tally((c) => /^Alerts/.test(c.check))}`,
    `Guideline examples where the suggestion agrees: ${exampleRows.filter((r) => r.agrees === "yes").length} of ${examples.length}`,
    `All checks: ${tally(() => true)}`, ""].join("\n");
  fs.writeFileSync(path.join(outDir, "summary.txt"), summary);
  console.log(summary);
  for (const c of checks.filter((x) => x.result === "FAIL").slice(0, 30)) console.log(`FAIL ${c.part}${c.case} ${c.check}: expected ${c.expected}, got ${c.actual}`);
  return checks.every((c) => c.result === "PASS");
}

let ok = false;
try {
  server(`${BIN}/initdb -D ${dir}/data -A trust -U postgres`);
  // Supabase servers run in UTC, so this one does too.
  server(`LD_PRELOAD=${FAKETIME} FAKETIME_TIMESTAMP_FILE=${clockFile} FAKETIME_NO_CACHE=1 FAKETIME_DONT_FAKE_MONOTONIC=1 ${BIN}/pg_ctl -D ${dir}/data -l ${dir}/log -w -o "-p ${PORT} -k ${dir} -c listen_addresses= -c timezone=UTC -c fsync=off -c autovacuum=off" start`);
  psql("postgres", ["-c", "create database pdpa"]);
  const files = [path.join(here, "../00_local_supabase_stub.sql"), ...fs.readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort().map((f) => path.join(migrations, f)), path.join(here, "../01_fixtures.sql")];
  for (const f of files) psql("pdpa", ["-f", f]);
  ok = run();
} finally {
  try { server(`${BIN}/pg_ctl -D ${dir}/data -m immediate stop`); } catch {}
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(built, { recursive: true, force: true });
}
process.exit(ok ? 0 : 1);
