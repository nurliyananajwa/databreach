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
  require.resolve("typescript/bin/tsc"), "lib/report-helper.ts", "lib/notices.ts", "lib/report-csv.ts", "lib/action-state.ts", "lib/activity.ts", "lib/steps.ts",
  "--module", "commonjs", "--moduleResolution", "node", "--target", "ES2022",
  "--resolveJsonModule", "--esModuleInterop", "--skipLibCheck", "--outDir", out
], { cwd: root, stdio: "inherit" });
after(() => fs.rmSync(out, { recursive: true, force: true }));
const { suggestReport } = require(path.join(out, "report-helper.js"));
const { noticeSummary, needsApproval, WRITTEN, missingPart, addedLater, isAsked, readWritten, writtenText } = require(path.join(out, "notices.js"));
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
test("Commissioner notice asks for every part of the official form", () => {
  const fields = WRITTEN.commissioner, draft = {};
  // Filled in one part at a time: each empty part is named in turn, and nothing is left at the end.
  for (const f of fields) {
    if (f.optional || !isAsked(f, draft)) continue;
    assert.equal(missingPart("commissioner", draft), f.label);
    draft[f.key] = f.many ? [f.options[0]] : f.options ? f.options[0] : f.date ? "2026-12-23" : f.count ? "36" : "Known text";
  }
  assert.equal(missingPart("commissioner", draft), undefined);
  assert.equal(missingPart("commissioner", { ...draft, data_records: "None" }), "Number of data records");
  assert.equal(missingPart("commissioner", { ...draft, within_72h: "No" }), "Reason for the delay");
  assert.equal(missingPart("commissioner", { ...draft, within_72h: "No", within_72h_detail: "Public holiday" }), undefined);
  assert.equal(missingPart("commissioner", { ...draft, people_told: "No, but we intend to notify them", people_told_how: "" }), undefined);
});

test("notice answers: only listed choices and asked parts are kept", () => {
  const form = { cause: ["Made up"], stored_in: ["Malaysia", "Other countries"], stored_in_detail: ["Singapore"], within_72h: ["Yes"], within_72h_detail: ["left over"], people_told: ["No, but we intend to notify them"], people_told_how: ["Public announcement"] };
  const d = readWritten("commissioner", (k) => form[k]?.[0] ?? "", (k) => form[k] ?? []);
  assert.equal(d.cause, ""); assert.deepEqual(d.stored_in, ["Malaysia", "Other countries"]); assert.equal(d.within_72h_detail, ""); assert.equal(d.people_told_how, "");
  assert.equal(writtenText(WRITTEN.commissioner.find((f) => f.key === "stored_in"), d), "Malaysia; Other countries: Singapore");
});

test("the longest possible Commissioner notice fits the database's 20,000 characters", () => {
  const d = readWritten("commissioner", () => "x".repeat(5000), (k) => { const f = WRITTEN.commissioner.find((x) => x.key === k); return f.many ? [...f.options] : [f.detailFor?.[0] ?? f.options[0]]; });
  assert.ok(JSON.stringify(d).length < 17000, `${JSON.stringify(d).length}`);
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

const { describeChange } = require(path.join(out, "activity.js"));
test("every audited table reads as a plain noun, never its table name", () => {
  const tables = ["organisations", "data_sets", "data_fields", "incidents", "decisions", "notifications", "tasks", "profiles", "invitations",
    "assessments", "deadlines", "incident_data_sets", "exposed_fields", "reports", "alerts"];
  for (const t of tables) for (const a of ["insert", "update", "delete"]) {
    const line = describeChange(t, a);
    assert.ok(!line.includes(t), `${t}:${a} reads "${line}"`);
  }
  assert.equal(describeChange("reports", "update"), "Changed a saved report");
});

const { stepOf } = require(path.join(out, "steps.js"));
test("an out-of-date decision sends the incident back a step, never to Done", () => {
  assert.equal(stepOf("decided", true), 4);            // no notice needed: done
  assert.equal(stepOf("decided", true, 1), 1);         // facts changed: assess again
  assert.equal(stepOf("decided", true, 2), 2);         // newer assessment: decide again
  assert.equal(stepOf("notified", false, 2), 2);
  assert.equal(stepOf("reported", false, 2), 0);       // never moves an incident forward
});
