// Compiles pure TypeScript modules to a temporary directory, then runs Node's
// built-in test runner. No live Supabase connection or credentials are used.
const assert = require("node:assert/strict");
const { test, after } = require("node:test");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const out = fs.mkdtempSync(path.join(os.tmpdir(), "databreach-unit-"));
execFileSync(process.execPath, [
  require.resolve("typescript/bin/tsc"), "lib/report-helper.ts", "lib/notices.ts", "lib/report-csv.ts", "lib/action-state.ts",
  "--module", "commonjs", "--moduleResolution", "node", "--target", "ES2022",
  "--resolveJsonModule", "--esModuleInterop", "--skipLibCheck", "--outDir", out
], { cwd: root, stdio: "inherit" });
after(() => fs.rmSync(out, { recursive: true, force: true }));
const { suggestReport } = require(path.join(out, "report-helper.js"));
const { noticeSummary, needsApproval, WRITTEN, missingPart, addedLater } = require(path.join(out, "notices.js"));
const sets = [
  { id: "payroll", name: "Payroll records" },
  { id: "staff", name: "Staff records" },
  { id: "clients", name: "Client contact list" }
];
const examples = [
  ["wrong_recipient", "Payroll file sent to wrong recipient. A staff member accidentally emailed a spreadsheet containing employee salaries and payroll records to the wrong client. The sender recalled the message and requested deletion.", ["payroll"]],
  ["unauthorised_access", "Unauthorised access. A hacker logged into the payroll system with stolen credentials and accessed employee records.", ["payroll", "staff"]],
  ["lost_stolen", "Lost device. A laptop containing staff records was stolen from a car.", ["staff"]],
  ["accidental_disclosure", "Accidental publication. A staff member accidentally made a shared folder publicly accessible online with employee records.", ["staff"]],
  ["malware", "Ransomware. Ransomware encrypted the company payroll files and displayed a ransom demand.", ["payroll"]],
  ["insider_misuse", "Insider misuse. An employee deliberately copied staff records and sold them without authorization.", ["staff"]],
  [null, "Unknown circumstances caused suspected exposure; the cause is not yet known.", []],
];
for (const [type, narrative, dataSets] of examples) test(`suggestion: ${type ?? "uncertain"}`, () => {
  const result = suggestReport(narrative, sets);
  assert.equal(result.type, type);
  assert.deepEqual(result.places.map(s => s.id).sort(), [...dataSets].sort());
});
test("literal client contact list matches, not just client", () => {
  const result = suggestReport("The client contact list was accidentally published to a public website.", sets);
  assert.ok(result.places.some(s => s.id === "clients"));
  assert.ok(!suggestReport("Someone contacted the wrong client about an incident.", sets).places.some(s => s.id === "clients"));
});
test("short input and generic record mention do not force a match", () => {
  assert.equal(suggestReport("data", sets).tooShort, true);
  assert.deepEqual(suggestReport("Some records were involved but the type is unknown.", sets).places, []);
});
const both = { notify_commissioner: true, notify_subjects: true };
const c = status => ({ recipient: "commissioner", status });
const s = status => ({ recipient: "data_subjects", status });
test("notices summary accounts for partially completed notices", () => {
  assert.equal(noticeSummary([], both), "Not started");
  assert.equal(noticeSummary([c("sent")], both), "1 sent · 1 pending");
  assert.equal(noticeSummary([c("sent"), s("draft")], both), "1 sent · 1 draft");
  assert.equal(noticeSummary([c("sent"), s("sent")], both), "2 sent");
});
test("notices summary preserves approval workflow statuses", () => {
  assert.equal(noticeSummary([c("pending_approval")], both), "Waiting for approval");
  assert.equal(noticeSummary([c("approved")], both), "Approved: record as sent");
  assert.equal(noticeSummary([c("returned")], both), "Sent back");
  assert.equal(noticeSummary([], null, true), "Decision out of date");
  assert.equal(noticeSummary([], { notify_commissioner: false, notify_subjects: false }), "Not needed");
  assert.equal(needsApproval("commissioner"), true);
  assert.equal(needsApproval("data_subjects"), false);
  assert.equal(needsApproval("commissioner_update"), false);
});
test("Commissioner notice asks for the parts in guideline 7.4", () => {
  const keys = WRITTEN.commissioner.map((f) => f.key);
  for (const k of ["data_records", "chronology", "measures_for_people"]) assert.ok(keys.includes(k), k);
  const full = Object.fromEntries(keys.map((k) => [k, "Fictional text"]));
  const missing = (draft) => missingPart("commissioner", (k) => draft[k] ?? "")?.key;
  assert.equal(missing(full), undefined);
  for (const k of keys) assert.equal(missing({ ...full, [k]: " " }), k);
  assert.equal(missing({ ...full, data_records: "36" }), undefined);
  assert.equal(missing({ ...full, data_records: "Not known yet" }), undefined);
  assert.equal(missing({ ...full, data_records: "?" }), "data_records");
  assert.equal(missing({ ...full, chronology: "36" }), "chronology");
});
test("a finished notice from before a part was added is not called unwritten", () => {
  const old = { description: "Fictional text" };
  for (const status of ["pending_approval", "approved", "sent"]) assert.equal(addedLater({ status, draft: old }, "chronology"), true);
  for (const status of ["draft", "returned"]) assert.equal(addedLater({ status, draft: old }, "chronology"), false);
  assert.equal(addedLater({ status: "sent", draft: { ...old, chronology: "" } }, "chronology"), false);
});

const { readReportFilters, inReport, summarise } = require(path.join(out, "reports.js"));
const { csvCell, toCsv, readDetails, CSV_COLUMNS } = require(path.join(out, "register.js"));
const { reportCsv } = require(path.join(out, "report-csv.js"));
const row = (overrides) => ({ incident_id: "id", code: "INC-TEST", title: "Synthetic payroll event", incident_type: "wrong_recipient", status: "reported", aware_at: "2026-01-31T16:00:00Z", reported_at: "2026-01-31T17:00:00Z", individuals_affected: null, data_types: ["Name", "Salary"], sensitive: false, decision: null, decision_reason: null, decided_at: null, decision_current: false, commissioner_sent_at: null, subjects_sent_at: null, delay_reason: null, closed_at: null, retain_until: null, ...overrides });
test("report periods are bounded consistently to 36 months", () => {
  const f = readReportFilters({from: "2020-01", to: "2026-12", type: "constructor"});
  assert.equal(f.rangeLimited, true);
  assert.equal(f.from, "2024-01");
  assert.equal(f.type, "");
  const rows = inReport([row({aware_at: "2023-12-01T00:00:00Z"}), row({})], f);
  const s = summarise(rows, f);
  assert.equal(s.months.length, 36);
  assert.equal(s.byMonth.reduce((a,b)=>a+b,0), s.total);
});
test("report month and filters use Malaysian time", () => {
  const f = readReportFilters({from: "2026-02", to: "2026-02", type: "wrong_recipient", stage: "reported"});
  const rows = inReport([row({}), row({status:"closed"}), row({incident_type:"malware"}), row({aware_at:"2026-01-31T15:59:00Z"})], f);
  assert.equal(rows.length, 1);
  const s = summarise(rows, f);
  assert.equal(s.total, 1);
  assert.deepEqual(s.byMonth, [1]);
  assert.equal(s.matrix.flatMap(r=>r.cells).reduce((a,b)=>a+b,0),1);
});
test("CSV handles quotes, commas, lines, formula prefixes and UTF-8 BOM", () => {
  assert.equal(csvCell('A,"B"'), '"A,""B"""');
  assert.equal(csvCell("=1+1"), "'=1+1");
  assert.equal(csvCell("  +1"), "'  +1");
  assert.equal(csvCell("\n@SUM(A1)"), "\"'\n@SUM(A1)\"");
  const result = toCsv([row({title:'Payroll, "QA"'})]);
  assert.equal(result.charCodeAt(0), 0xFEFF);
  assert.ok(result.includes('"Payroll, ""QA"""'));
  assert.ok(result.endsWith("\r\n"));
});
test("register CSV adds the three details only when the database has them", () => {
  const q = {data:[{incident_id:"id",data_records:"36",chronology:"09:10 sent\n10:25 found",likely_consequences:"=scam"}],error:null};
  const withThem = toCsv([row({}),row({incident_id:"other"})], readDetails(q).details);
  assert.ok(withThem.includes("Number of data records,Order of events,What it could mean for the people affected"));
  assert.ok(withThem.includes('36,"09:10 sent\n10:25 found",\'=scam'));
  assert.ok(withThem.endsWith(",,,\r\n"));
  assert.ok(!withThem.includes("Root cause"));
  const full = toCsv([row({})], readDetails({data:[{...q.data[0],root_cause:"No check",containment_measures:"File deleted",systems_affected:"Payroll (HR system)"}],error:null}).details);
  for (const x of ["Root cause","What has been done to contain it","System affected","No check","File deleted","Payroll (HR system)"]) assert.ok(full.includes(x), x);
  const old = readDetails({data:null,error:{code:"PGRST202"}});
  assert.deepEqual(old, {details:null,failed:false});
  assert.equal(toCsv([row({})], old.details).split("\r\n")[0].split(",").length, CSV_COLUMNS.length);
  assert.equal(readDetails({data:null,error:{code:"42501"}}).failed, true);
});
test("report CSV filters rows and includes matching aggregate tables", () => {
  const f = readReportFilters({from:"2026-02",to:"2026-02",type:"wrong_recipient",stage:"reported"});
  const result = reportCsv([row({code:"INC-INCLUDED"}),row({code:"INC-EXCLUDED",status:"closed"})],f);
  assert.equal(result.charCodeAt(0),0xFEFF);
  assert.ok(result.includes("INC-INCLUDED"));
  assert.ok(!result.includes("INC-EXCLUDED"));
  assert.ok(result.includes("Total,1,0,0,0,0,0,1"));
  assert.ok(result.includes("Feb 2026,1"));
});

const { afterDraftSave, recordMessageForDraft } = require(path.join(out, "action-state.js"));
test("record validation is visible until a successful draft save", () => {
  const blank = afterDraftSave({}, {ok:"Draft saved"});
  const error = {error:"Fill in What you can do", draftRevision:blank.draftRevision};
  assert.equal(recordMessageForDraft(error, blank.draftRevision).error, error.error);
  const failed = afterDraftSave(blank, {error:"Save failed"});
  assert.equal(recordMessageForDraft(error, failed.draftRevision).error, error.error);
  const corrected = afterDraftSave(failed, {ok:"Draft saved"});
  assert.deepEqual(recordMessageForDraft(error, corrected.draftRevision), {});
  const newError = {error:"Choose how it was sent", draftRevision:corrected.draftRevision};
  assert.equal(recordMessageForDraft(newError, corrected.draftRevision).error, newError.error);
});
