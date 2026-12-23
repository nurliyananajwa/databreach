// Fills the temporary copy with 500 fictional incidents from the last two years.
// Each one goes through the system's own actions as the right user, with the
// database clock moved to the moment of each step, so nothing is written around the rules.
// The random choices use a fixed seed: every run makes the same incidents, relative to now.
const { spawnSync, execFileSync } = require("node:child_process"), fs = require("node:fs");
const HOST = ["-h", "/tmp/pdpa-web/run", "-p", "54332", "-U", "postgres", "-d", "pdpa", "-XqAt", "-v", "ON_ERROR_STOP=1"];
const sql = (q) => execFileSync("psql", [...HOST, "-c", q], { encoding: "utf8" }).trim();
const H = 3.6e6, D = 24 * H, NOW = Date.now(), N = 500;
let seed = 20261223; const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)], between = (a, b) => a + rnd() * (b - a), q = (s) => `'${String(s).replace(/'/g, "''")}'`, ts = (ms) => q(new Date(ms).toISOString());
const WHO = { farid: "lead@test.local", siti: "staff@test.local", ahmad: "staff2@test.local", najwa: "manager@test.local" };
const uid = Object.fromEntries(Object.entries(WHO).map(([k, e]) => [k, sql(`select id from auth.users where email=${q(e)}`)]));
for (const id of Object.values(uid)) sql(`begin; select set_config('request.jwt.claims', jsonb_build_object('sub','${id}','role','authenticated')::text, true); set local role authenticated; select public.claim_invitation(); commit;`);
const SETS = [["Payroll records", "farid", [["Full name", "other"], ["IC number", "identity"], ["Bank account number", "financial"], ["Salary", "financial"]]], ["Staff records", "farid", [["Full name", "other"], ["IC number", "identity"], ["Home address", "contact"], ["Medical certificate details", "sensitive"]]],
  ["Client contact list", "siti", [["Full name", "other"], ["Email address", "contact"], ["Phone number", "contact"]]], ["Client portal accounts", null, [["Username", "other"], ["Password", "other"]]], ["Job applications", "najwa", [["Full name", "other"], ["Email address", "contact"], ["Education history", "other"]]],
  ["Leave records", "siti", [["Staff ID", "identity"], ["Reason for leave", "sensitive"]]], ["Invoices", null, [["Contact person", "other"], ["Bank account number", "financial"]]], ["Visitor log", "ahmad", [["Full name", "other"], ["Phone number", "contact"], ["Car plate number", "identity"]]]];
const TYPES = ["unauthorised_access", "lost_stolen", "wrong_recipient", "accidental_disclosure", "malware", "insider_misuse", "other"];
const WHAT = { unauthorised_access: "Unknown sign-in to the system", lost_stolen: "Laptop left in a taxi", wrong_recipient: "File emailed to the wrong client", accidental_disclosure: "Folder shared with everyone", malware: "Ransom note on an office computer", insider_misuse: "Records opened without a reason", other: "Papers found in the bin" };
const ev = []; const at = (t, who, text) => { if (t < NOW - 60e3) ev.push({ t, who, text }); return t < NOW - 60e3; };
const start = NOW - 730 * D;
SETS.forEach(([name, owner, fields], i) => at(start + i * H, "farid", `select public.save_data_set(null, ${q(name)}, 'Office system', 'HR team', 'Fictional', '7 years', ${owner ? q(uid[owner]) : "null"}, null, 100, ${q(JSON.stringify(fields.map(([n, c]) => ({ name: n, category: c }))))}::jsonb) as s${i} \\gset`));
for (let i = 1; i <= N; i++) {
  // Four in five are spread over the two years; the rest fall in the last three weeks, so many are still open.
  const aware = i % 5 ? between(start + 2 * D, NOW - 2 * H) : between(NOW - 21 * D, NOW - 2 * H), type = pick(TYPES), s = Math.floor(rnd() * 8), fields = SETS[s][2].filter(() => rnd() < 0.6); if (!fields.length) fields.push(SETS[s][2][0]);
  const f = `(select array_agg(id) from public.data_fields where data_set_id=:'s${s}' and field_name in (${fields.map((x) => q(x[0])).join(",")}))`;
  const people = rnd() < 0.12 ? 1001 + Math.floor(rnd() * 9000) : 1 + Math.floor(rnd() * 900), stop = rnd();
  let t = aware + between(0.2, 6) * H; const v = (n) => `:'${n}${i}'`;
  if (!at(t, pick(["siti", "ahmad", "farid"]), `select public.report_incident(${q(`${WHAT[type]} (${i})`)}, 'Fictional report for the test.', ${ts(aware)}, array[:'s${s}']::uuid[], ${q(type)}) as i${i} \\gset`)) at(NOW - 90e3, "siti", `select public.report_incident(${q(`${WHAT[type]} (${i})`)}, 'Fictional report for the test.', ${ts(aware)}, array[:'s${s}']::uuid[], ${q(type)}) as i${i} \\gset`);
  if (stop < 0.03) continue; // never assessed
  t += between(0.5, 10) * H; at(t, "farid", `select public.confirm_exposure(${v("i")}, ${f}, ${people});`);
  if (stop < 0.05) continue; // stuck at the assessment
  const judge = (a, b) => q(JSON.stringify({ PHYSICAL_PROPERTY: { answer: a, reason: "Answered for the test." }, ILLEGAL_MISUSE: { answer: b, reason: "Answered for the test." } }));
  t += between(0.2, 6) * H; at(t, "farid", `select count(*) from public.run_assessment(${v("i")}, ${judge(rnd() < 0.05, rnd() < 0.15)}::jsonb) \\g /dev/null`);
  t += between(0.2, 6) * H; const disagree = rnd() < 0.05;
  at(t, "farid", `select ${disagree ? "true" : "notify_commissioner"} as c${i}, ${disagree ? "true" : "notify_subjects"} as p${i} from public.suggested_decision(${v("i")}) \\gset\nselect public.record_decision(${v("i")}, ${v("c")}, ${v("p")}, 'Decided for the test, with a reason.') \\g /dev/null`);
  const tasks = Math.floor(rnd() * 3); let done = t;
  for (let k = 1; k <= tasks; k++) { const made = t + k * 0.1 * H, due = made + between(1, 6) * D, late = rnd() < 0.2, fin = made + (late ? between(6, 12) : between(0.2, 1)) * D, who = pick(["siti", "ahmad", "farid"]);
    at(made, "farid", `select public.add_task(${v("i")}, 'Follow-up task ${k}', ${q(uid[who])}, ${ts(due)}) as t${k}_${i} \\gset`); if (stop < 0.08 && k === 1) { done = Infinity; continue; } at(fin, who, `select public.complete_task(:'t${k}_${i}');`); done = Math.max(done, fin); }
  if (stop > 0.08 && stop < 0.11) { at(t + 2 * D, "farid", `select public.confirm_exposure(${v("i")}, ${f}, ${people + 50});`); continue; } // the facts changed and nobody decided again
  const late = rnd() < 0.08; let c = late ? aware + between(73, 120) * H : Math.min(t + between(3, 24) * H, aware + 71 * H), last = c;
  if (stop < 0.13) { at(Math.max(c - H, t + 0.3 * H), "farid", `\\if :c${i}\nselect public.save_notification_draft(${v("i")}, 'commissioner', '{"description":"Fictional"}') as n${i} \\gset\nselect public.submit_notification(${v("n")});\n\\endif`); continue; } // waiting for approval
  c = Math.max(c, t + 0.6 * H);
  at(c - 0.4 * H, "farid", `\\if :c${i}\nselect public.save_notification_draft(${v("i")}, 'commissioner', '{"description":"Fictional"}') as n${i} \\gset\nselect public.submit_notification(${v("n")});\n\\endif`);
  at(c - 0.2 * H, "najwa", `\\if :c${i}\nselect public.approve_notification(${v("n")});\n\\endif`);
  at(c + 60e3, "farid", `\\if :c${i}\nselect public.record_notification_sent(${v("n")}, ${ts(c)}, 'Letter', null, ${late ? "'The office was closed for a public holiday.'" : "null"});\n\\endif`);
  last = c + between(0.5, 5) * D;
  at(last, "farid", `\\if :p${i}\nselect public.save_notification_draft(${v("i")}, 'data_subjects', '{"what_happened":"Fictional"}') as m${i} \\gset\nselect public.record_notification_sent(${v("m")}, ${ts(last - 60e3)}, 'Letter to each person');\n\\endif`);
  const end = Math.max(last + between(0.5, 6) * D, done + 0.1 * H); if (!Number.isFinite(end)) continue;
  at(end, "farid", `\\if :c${i}\nselect public.mark_followup_done(${v("i")});\n\\endif`); at(end + 0.1 * H, "farid", `select public.close_incident(${v("i")});`);
}
ev.sort((a, b) => a.t - b.t);
const script = ev.map((e) => `\\! echo ${Math.round((e.t - Date.now()) / 1000)} > /tmp/pdpa-web/clock\nbegin;\nselect set_config('request.jwt.claims', jsonb_build_object('sub','${uid[e.who]}','role','authenticated')::text, true) \\g /dev/null\nset local role authenticated;\n${e.text}\ncommit;\nselect private.generate_alerts() \\g /dev/null`).join("\n") + "\n";
fs.writeFileSync("/tmp/pdpa-web/seed.sql", script);
const t0 = Date.now(), r = spawnSync("psql", [...HOST, "-f", "/tmp/pdpa-web/seed.sql"], { encoding: "utf8", maxBuffer: 1e9 });
fs.writeFileSync("/tmp/pdpa-web/clock", "+0\n");
if (r.status) { console.error(r.stderr.slice(0, 2000)); process.exit(1); }
sql("select private.generate_alerts()"); sql("analyze");
console.log(`${ev.length} steps in ${Math.round((Date.now() - t0) / 1000)} s`, sql("select count(*) from public.incidents"), "incidents");
console.log(sql("select status, count(*) from public.incidents group by 1 order by 1"));
