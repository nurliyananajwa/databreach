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
  require.resolve("typescript/bin/tsc"), "lib/report-helper.ts", "lib/notices.ts",
  "--module", "commonjs", "--moduleResolution", "node", "--target", "ES2022",
  "--resolveJsonModule", "--esModuleInterop", "--skipLibCheck", "--outDir", out
], { cwd: root, stdio: "inherit" });
after(() => fs.rmSync(out, { recursive: true, force: true }));
const { suggestReport } = require(path.join(out, "report-helper.js"));
const { noticeSummary, needsApproval } = require(path.join(out, "notices.js"));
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
