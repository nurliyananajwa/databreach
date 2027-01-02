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
  require.resolve("typescript/bin/tsc"), "lib/assistant/conversation.ts", "lib/assistant/understand.ts", "lib/notices.ts", "lib/report-csv.ts", "lib/action-state.ts", "lib/activity.ts", "lib/steps.ts",
  "--module", "commonjs", "--moduleResolution", "node", "--target", "ES2022",
  "--strict", "--resolveJsonModule", "--esModuleInterop", "--skipLibCheck", "--outDir", out
], { cwd: root, stdio: "inherit" });
after(() => fs.rmSync(out, { recursive: true, force: true }));
const { noticeSummary, needsApproval, WRITTEN, missingPart, addedLater, isAsked, readWritten, writtenText } = require(path.join(out, "notices.js"));
// ---- the AI assistant ----
const { classify, prepare } = require(path.join(out, "assistant/classify.js"));
const { makeUnderstand } = require(path.join(out, "assistant/understand.js"));
const { NEW_CHAT, reply, hidePersonalData } = require(path.join(out, "assistant/conversation.js"));
const { ANSWERS } = require(path.join(out, "assistant/answers.js"));
const { ANSWERS_MS, languageOf } = require(path.join(out, "assistant/words.js"));
const { readWhen } = require(path.join(out, "assistant/when.js"));
const { matchingDataSets } = require(path.join(out, "assistant/data-sets.js"));
const typeModel = prepare(require(path.join(out, "assistant/type-model.json")));
const questionModel = prepare(require(path.join(out, "assistant/question-model.json")));
const understand = makeUnderstand(typeModel, questionModel);
const sets = [
  { id: "payroll", name: "Payroll records" },
  { id: "staff", name: "Staff records" },
  { id: "clients", name: "Client contact list" }
];
const NOW = new Date("2026-12-24T11:00:00+08:00").getTime(); // a Thursday
/** Plays a whole chat: strings are typed, { press } presses the button with that label. */
function chatWith(...messages) {
  let chat = NEW_CHAT, bot = [], form = { ...NEW_CHAT.draft };
  const said = [];
  for (const m of messages) {
    const say = typeof m === "string" ? { kind: "text", text: m } : bot.at(-1).choices.find((c) => c.label === m.press)?.say;
    assert.ok(say, `no button "${m.press}" after: ${bot.at(-1)?.text}`);
    const turn = reply({ ...chat, draft: form }, say, { now: NOW, sets, understand });
    ({ chat, bot } = turn); form = { ...form, ...turn.fill };
    said.push(...bot.map((b) => b.text));
  }
  return { chat, bot, form, said, last: bot.at(-1) };
}

test("AI: the browser gives the same answers as the Python training code", () => {
  const expected = JSON.parse(fs.readFileSync(path.join(root, "ai/report-helper/data/expected.json"), "utf8"));
  for (const [name, model] of [["type-model", typeModel], ["question-model", questionModel]]) {
    assert.ok(expected[name].length > 90);
    for (const e of expected[name]) {
      const got = classify(model, e.text).find((g) => g.label === e.label);
      assert.ok(Math.abs(got.p - e.p) < 0.02, `${e.text}: Python ${e.p}, browser ${got.p}`);
    }
  }
});
test("AI: every question the model knows has an answer, and the other way round", () => {
  assert.deepEqual(questionModel.labels.filter((l) => l !== "report").sort(), Object.keys(ANSWERS).sort());
});
test("AI chat: a whole report, in English", () => {
  const r = chatWith("I sent the payroll records to the wrong client", { press: "Yes, that's right" }, "yesterday 3:30pm", { press: "Yes, Payroll records" }, "I asked the client to delete the email");
  assert.deepEqual(r.form, {
    title: "I sent the payroll records to the wrong client", type: "wrong_recipient", date: "2026-12-23", time: "15:30", sets: ["payroll"],
    description: "I sent the payroll records to the wrong client\nDone so far: I asked the client to delete the email",
  });
  assert.match(r.last.text, /press Send report. I can't send it for you/);
});
test("AI chat: a whole report, in Malay, with everything skipped", () => {
  const r = chatWith("Laptop syarikat kena curi dalam kereta", "betul", "semalam pukul 9 malam", "tak pasti", { press: "Belum buat apa-apa" });
  assert.equal(r.form.type, "lost_stolen"); assert.equal(r.form.date, "2026-12-23"); assert.equal(r.form.time, "21:00"); assert.deepEqual(r.form.sets, []);
  assert.equal(r.chat.step, "review");
});
test("AI chat: it answers in the language of the message", () => {
  const my = chatWith("Saya terhantar rekod gaji kepada pelanggan yang salah", { press: "Ya, betul" }, "semalam pukul 3 petang", { press: "Ya, Payroll records" }, "saya sudah minta mereka padam e-mel itu");
  assert.equal(my.form.type, "wrong_recipient"); assert.match(my.form.description, /Tindakan setakat ini: saya sudah/); assert.match(my.last.text, /tekan Send report/);
  assert.doesNotMatch(my.said.join(" ").replace("Sent to the wrong person", ""), /\b(?:the|please|which)\b/i);
  assert.match(chatWith("berapa lama masa untuk lapor?").last.text, /72 jam/); assert.match(chatWith("how long do we have to report?").last.text, /within 72 hours/);
  assert.match(chatWith("apa hukumannya kalau tak lapor", "what is the penalty for not reporting").last.text, /can be fined/);
  for (const [m, want] of [["laptop syarikat kena curi", "ms"], ["I sent the wrong file", "en"], ["ok", "en"], ["fail payroll kena hack semalam", "ms"], ["someone hantar the file to the wrong client", "en"]]) assert.equal(languageOf(m, "en"), want, m);
  assert.equal(languageOf("ok", "ms"), "ms");
  for (const t of Object.keys(ANSWERS)) { assert.ok(ANSWERS_MS[t].text); assert.equal(!!ANSWERS_MS[t].ask, !!ANSWERS[t].ask, t); assert.equal(!!ANSWERS_MS[t].link, !!ANSWERS[t].link, t); }
});
test("AI chat: it suggests, and nothing is chosen until the person agrees", () => {
  const first = chatWith("I sent the payroll file to the wrong client");
  assert.equal(first.form.type, ""); assert.match(first.last.text, /Sent to the wrong person.*I'm (quite sure|not certain)/);
  const r = chatWith("I sent the payroll file to the wrong client", "no", { press: "Accidentally shared or published" });
  assert.equal(r.form.type, "accidental_disclosure");
});
test("AI chat: when it is not sure it says so and offers choices", () => {
  const r = chatWith("I want to report a breach", "Kata laluan bocor dan orang luar buka fail pelanggan");
  assert.equal(r.form.type, ""); assert.match(r.last.text, /tidak pasti ini jenis/); assert.ok(r.last.choices.length >= 3);
});
test("AI chat: a question in the middle is answered, then the report goes on", () => {
  const r = chatWith("I sent the payroll file to the wrong client", { press: "Yes, that's right" }, "what is the 72 hour rule?");
  assert.match(r.said.at(-2), /72 hours/); assert.match(r.last.text, /Back to your report. When did/); assert.equal(r.chat.step, "when");
});
test("AI chat: what the person already filled in is not asked again or overwritten", () => {
  const chat = { ...NEW_CHAT, draft: { ...NEW_CHAT.draft, title: "My own summary here", date: "2026-12-24", time: "09:00", type: "lost_stolen", sets: ["staff"] } };
  const turn = reply(chat, { kind: "text", text: "The staff laptop was stolen from my car" }, { now: NOW, sets, understand });
  assert.deepEqual(Object.keys(turn.fill), ["description"]); assert.equal(turn.chat.step, "done");
});
test("AI chat: real personal data is hidden before it reaches the form", () => {
  const r = chatWith("I emailed the IC 900101-14-5678 and phone 012-345 6789 of ali@example.com to the wrong client on 23-12-2026");
  assert.doesNotMatch(JSON.stringify([r.form, r.said]), /5678|6789|ali@/); assert.match(r.said[0], /hid something/); assert.match(r.form.description, /23-12-2026/);
  assert.equal(hidePersonalData("RM500 for 1200 people, form 24/12").hidden, false);
});
test("AI chat: unrelated messages do not start a report", () => {
  for (const m of ["tell me a joke", "hello", "terima kasih", "asdf"]) assert.equal(chatWith(m).form.description, "", m);
});
test("AI chat: dates and times", () => {
  const ok = { "just now": "2026-12-24 11:00", "today 10:30am": "2026-12-24 10:30", "10.15 am": "2026-12-24 10:15", "2 hours ago": "2026-12-24 09:00", "30 minit lepas": "2026-12-24 10:30",
    "yesterday 3pm": "2026-12-23 15:00", "semalam pukul 3 petang": "2026-12-23 15:00", "23 Dec 14:05": "2026-12-23 14:05", "22/12 9am": "2026-12-22 09:00", "Dec 22 at 9pm": "2026-12-22 21:00",
    "last night at 11": "2026-12-23 23:00", "Monday 8am": "2026-12-21 08:00", "3 days ago at 4pm": "2026-12-21 16:00", "this morning at 8": "2026-12-24 08:00", "pagi tadi pukul 8": "2026-12-24 08:00",
    "31/12 10am": "2025-12-31 10:00", "yesterday at noon": "2026-12-23 12:00", "2026-12-20 03:00": "2026-12-20 03:00", "tengah hari semalam": "2026-12-23 12:00", "12am yesterday": "2026-12-23 00:00" };
  for (const [text, want] of Object.entries(ok)) { const w = readWhen(text, NOW); assert.equal(w.ok && `${w.date} ${w.time}`, want, text); }
  const no = { "yesterday": "time", "yesterday at 3": "half", "today 11pm": "past", "hello": "unknown", "25 Dec 2026 9am": "past" };
  for (const [text, need] of Object.entries(no)) assert.equal(readWhen(text, NOW).need, need, text);
  const r = chatWith("I lost the staff laptop on the train", "yes", "yesterday", "at 3", { press: "3:00 pm" });
  assert.equal(`${r.form.date} ${r.form.time}`, "2026-12-23 15:00");
});
test("data sets are matched by their full name, not by one common word", () => {
  const ids = (t) => matchingDataSets(t, sets).map((s) => s.id).sort();
  assert.deepEqual(ids("A spreadsheet with employee salaries and payroll records went to the wrong client."), ["payroll"]);
  assert.deepEqual(ids("The client contact list was published on a public website."), ["clients"]);
  assert.deepEqual(ids("A laptop with staff records was stolen from a car."), ["staff"]);
  assert.deepEqual(ids("Someone contacted the wrong client about an incident."), []);
  assert.deepEqual(ids("Some records were involved but the type is unknown."), []);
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

const { readReportFilters, namedPeriods, inReport, summarise } = require(path.join(out, "reports.js"));
const { csvCell, toCsv, readDetails, CSV_COLUMNS } = require(path.join(out, "register.js"));
const { reportCsv } = require(path.join(out, "report-csv.js"));
const row = (overrides) => ({ incident_id: "id", code: "INC-TEST", title: "Synthetic payroll event", incident_type: "wrong_recipient", status: "reported", aware_at: "2026-01-31T16:00:00Z", reported_at: "2026-01-31T17:00:00Z", individuals_affected: null, data_types: ["Name", "Salary"], sensitive: false, decision: null, decision_reason: null, decided_at: null, decision_current: false, commissioner_sent_at: null, subjects_sent_at: null, delay_reason: null, closed_at: null, retain_until: null, ...overrides });
test("reports open on the last 12 months, in Malaysian time, and this year can still be picked", () => {
  const now = new Date("2026-12-31T16:30:00Z"), months = ({ from, to }) => [from, to]; // already 1 January 2027 in Malaysia
  assert.deepEqual(months(readReportFilters({}, now)), ["2026-02", "2027-01"]);
  assert.equal(summarise([], readReportFilters({}, now)).months.length, 12);
  assert.deepEqual(namedPeriods(now).map((x) => [x.label, x.from, x.to]), [["Last 12 months", "2026-02", "2027-01"], ["This year", "2027-01", "2027-01"]]);
  assert.deepEqual(months(readReportFilters({ from: "2027-01", to: "2027-01" }, now)), ["2027-01", "2027-01"]);
  assert.deepEqual(months(readReportFilters({ to: "2025-06" }, now)), ["2024-07", "2025-06"]);
});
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
