// Clicks through the evaluation on the real pages, in a real browser.
const { chromium } = require("playwright"); const fs = require("node:fs");
const EV = require("node:path").resolve(__dirname, ".."); const BASE = "http://localhost:3100"; const SHOTS = "/tmp/pdpa-web/shots"; fs.mkdirSync(SHOTS, { recursive: true });
const { execFileSync } = require("node:child_process");
const sql = (q) => execFileSync("psql", ["-h", "/tmp/pdpa-web/run", "-p", "54332", "-U", "postgres", "-d", "pdpa", "-XqAt", "-c", q], { encoding: "utf8" }).trim();
const setClock = (ms) => { const o = Math.round((ms - Date.now()) / 1000); fs.writeFileSync("/tmp/pdpa-web/clock", `${o < 0 ? "" : "+"}${o}\n`); };
const at = (k) => Date.parse(k.replace(" ", "T") + ":00+08:00");
const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const scr = (k) => `${+k.slice(8,10)} ${MON[+k.slice(5,7)-1]} ${k.slice(0,4)}, ${k.slice(11)}`;
const out = []; const check = (part, n, what, e, a) => { const ok = typeof e === "function" ? e(a) : String(e) === String(a); out.push({ part, case: n, check: what, expected: typeof e === "function" ? "(rule)" : String(e), actual: String(a), result: ok ? "PASS" : "FAIL" }); if (!ok) console.log("FAIL", part, n, what, "| want", String(e).slice(0,120), "| got", String(a).slice(0,200)); };
const has = (s) => Object.assign((a) => a.includes(s), { toString: () => `contains "${s}"` });
async function person(browser, role, clockMs) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, timezoneId: "Asia/Kuala_Lumpur" });
  if (clockMs) await ctx.clock.setFixedTime(clockMs);
  const p = await ctx.newPage(); p.setDefaultTimeout(12000);
  p.on("pageerror", (e) => check("errors", role, "page error", "none", e.message));
  await p.goto(BASE + "/sign-in"); await p.getByRole("button", { name: /Use a demo account/ }).click();
  await p.getByLabel("Demo account").selectOption(role); await p.getByRole("button", { name: "Sign in", exact: true }).click(); await p.waitForURL("**/home"); return p;
}
async function report(p, { title, date, time, type, sets }) {
  await p.goto(BASE + "/report"); await p.getByLabel("One-line summary").fill(title);
  await p.getByLabel("What happened, and what you have done so far").fill("Fictional breach used to test the system.");
  await p.getByLabel("Date", { exact: true }).fill(date); await p.getByLabel("Time", { exact: true }).fill(time);
  const read = await p.locator(".rep-when-read").innerText();
  await p.getByLabel(type, { exact: true }).check({ force: true });
  for (const s of sets) await p.locator(".rep-sets label", { hasText: s }).click();
  await p.getByRole("button", { name: "Send report" }).click(); const code = await p.locator(".rep-sent .code").innerText(); return { read, code };
}
async function open(p, code, title) { await p.goto(BASE + "/incidents"); await p.getByRole("link", { name: new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).first().click(); await p.waitForURL(/\/incidents\/[0-9a-f-]{36}/); return p.url().split("?")[0]; }
async function assess(p, s) {
  const ex = p.locator("#exposed");
  for (const [set, fields] of Object.entries(s.exposed)) for (const f of fields) {
    const sc = Object.keys(s.exposed).length > 1 ? ex.locator("fieldset").filter({ hasText: s.codes[set] }) : ex.locator("fieldset"); await sc.getByText(f, { exact: true }).click(); }
  await ex.getByLabel(/People affected/).fill(String(s.people)); await ex.getByRole("button", { name: "Save", exact: true }).click();
  const as = p.locator("#assessment"); const q = as.locator("fieldset");
  await q.nth(0).waitFor();
  for (const [i, a] of [s.physical, s.misuse].entries()) { await q.nth(i).getByText(a[0] ? "Yes" : "No", { exact: true }).click(); await q.nth(i).getByLabel(/Why/).fill(a[1]); }
  await as.getByRole("button", { name: "Run the assessment" }).click(); await unfold(p, "assessment"); await as.locator(".inc-rules li").nth(5).waitFor();
  const rules = {}; for (const li of await as.locator(".inc-rules li").all()) rules[(await li.locator("b").innerText())] = { chip: await li.locator(".inc-chip").innerText(), why: await li.locator("small").innerText() };
  const sug = await p.locator("#decision .inc-suggest b").innerText(); return { rules, sug };
}
async function decide(p, reason) { const d = p.locator("#decision"); await d.getByLabel(/Your reason/).fill(reason); await d.getByRole("button", { name: "Record decision" }).click(); await unfold(p, "decision"); await d.locator(".inc-record").waitFor(); return d.locator(".inc-record b").innerText(); }
// The three rows of the Deadlines panel, by name: "Overdue Was due 1 Apr 2026, 09:00"
const deadlines = async (p) => { await p.locator(".ip-clock .dash-dl > div").nth(2).waitFor(); return Object.fromEntries(await Promise.all((await p.locator(".ip-clock .dash-dl > div").all()).map(async (r) => [(await r.locator("dt").innerText()).replace(/^[\d]+ \w+\s+/, ""), (await r.locator("dd").innerText()).replace(/\s+/g, " ")]))); };
// A finished step folds to its heading: open it the way a person does
async function unfold(p, id) { const d = p.locator(`details#${id}`); await d.waitFor(); if (!(await d.evaluate((e) => e.open))) await d.locator("summary").click(); }
async function sendCommissioner(farid, najwa, url, code, sent) {
  await farid.goto(url + "?tab=notices"); const c = farid.locator("#notice-commissioner"); await c.getByRole("button", { name: "Start the draft" }).click();
  await c.getByLabel(/What happened/).waitFor(); await c.getByLabel(/What happened/).fill("Fictional notice text."); await c.getByLabel(/What it could mean/).fill("Fictional consequences."); await c.getByLabel(/What has been done/).fill("Fictional containment."); await c.getByLabel(/Order of events/).fill("Fictional order of events."); await c.getByLabel(/What is being done for/).fill("Fictional help for the people affected."); await c.getByLabel(/Number of data records/).fill("36"); await c.getByLabel(/Who the Commissioner/).fill("Farid, Compliance Officer");
  await c.getByLabel("Address of the organisation").fill("1 Fictional Road, Kuala Lumpur"); await c.getByLabel(/Who signs/).fill("Farid, Compliance Officer"); await c.getByLabel("How the cause was identified").fill("Found in the records."); await c.getByLabel("Malaysia", { exact: true }).check();
  if (!(await c.locator("input[name=how_affected]:checked").count())) await c.getByLabel("Data was lost").check();
  for (const [name, answer] of [["cause", "Human error"], ["breach_status", "Rectified or contained"], ["other_parties", "No"], ["only_malaysians", "Yes"], ["threat_contact", "No"], ["other_regulators", "No"]]) await c.locator(`select[name=${name}]`).selectOption(answer);
  const why = c.locator("input[name=within_72h_detail]"); if (await why.count()) await why.fill("Fictional reason for the delay."); const no = c.locator("input[name=people_told_detail]"); if (await no.count()) await no.fill("Harm is not likely.");
  await c.getByRole("button", { name: "Send for approval" }).click(); await c.getByText("Waiting for the Manager").waitFor();
  await najwa.goto(BASE + "/approvals"); const a = najwa.locator("section.ntc", { hasText: code + " ·" }); await a.getByRole("button", { name: "Approve", exact: true }).click(); await a.waitFor({ state: "detached" });
  await farid.goto(url + "?tab=notices", { waitUntil: "networkidle" }); await farid.waitForTimeout(400); await c.getByLabel(/Sent on/).fill(sent); await c.getByLabel("How it was sent").selectOption("Official online form"); await c.getByRole("button", { name: "Record as sent" }).click(); await c.locator(".ntc-sent").waitFor();
}
const RULES = { SCALE_1000: "More than 1,000 people", SENSITIVE_DATA: "Sensitive data", FINANCIAL_LOSS: "Financial loss or credit", IDENTITY_FRAUD: "Identity fraud", PHYSICAL_PROPERTY: "Physical harm or loss of property", ILLEGAL_MISUSE: "Illegal misuse" };
const SUG = { both: "Suggested: notify the Commissioner and the people affected.", commissioner: "Suggested: notify the Commissioner only.", register: "Suggested: register only." };
const TYPE = { unauthorised_access: "Hacking or unauthorised access", lost_stolen: "Lost or stolen device or paper", wrong_recipient: "Sent to the wrong person", accidental_disclosure: "Accidentally shared or published", malware: "Ransomware or malware", insider_misuse: "Misuse by an insider", other: "Other" };
const J = JSON.parse(fs.readFileSync(`${EV}/scenarios.json`)); const [h, ...L] = fs.readFileSync(`${EV}/deadlines.csv`, "utf8").trim().split("\n"); const T = L.map((l) => Object.fromEntries(l.split(",").map((v, i) => [h.split(",")[i], v])));
const nowKl = (d = 0) => new Date(Date.now() + 8 * 3.6e6 + d).toISOString().slice(0, 16);
async function guard(part, n, f, p) { try { await f(); } catch (e) { check(part, n, "Every step worked", "yes", e.message.split("\n").slice(0, 3).join(" ")); if (p) await p.screenshot({ path: `${SHOTS}/fail-${part}-${n}.png` }); } }
(async () => {
  const mode = process.argv[2], browser = await chromium.launch(); const t0 = Date.now();
  if (mode === "setup" || mode === "A") {
    setClock(Date.now()); const farid = await person(browser, "dp_lead"), siti = await person(browser, "staff"), najwa = await person(browser, "manager");
    if (!sql("select count(*) from public.data_sets where name='Payroll records'").startsWith("1")) for (const [name, fields] of Object.entries(J.dataSets))
      sql(`begin; select set_config('request.jwt.claims',(select jsonb_build_object('sub',id,'role','authenticated')::text from auth.users where email='lead@test.local'),true); set local role authenticated; select public.save_data_set(null,'${name}','Office system','HR team','Fictional','7 years',null,null,100,'${JSON.stringify(fields.map(([f, c]) => ({ name: f, category: c })))}'::jsonb); commit;`);
    if (mode === "A") { const codes = Object.fromEntries(sql("select name||'|'||code from public.data_sets").split("\n").map((x) => x.split("|")));
    for (const s of J.scenarios) await guard("A", s.n, async () => {
      s.codes = codes; const w = nowKl(-3.6e6); const { code } = await report(siti, { title: s.title, date: w.slice(0, 10), time: w.slice(11), type: TYPE[s.type], sets: Object.keys(s.exposed) });
      const url = await open(farid, code, s.title); const r = await assess(farid, s);
      for (const [c, l] of Object.entries(RULES)) { const m = s.expected.met.includes(c); const judged = c === "PHYSICAL_PROPERTY" || c === "ILLEGAL_MISUSE"; check("A", s.n, l, judged ? (m ? "Yes" : "No") : m ? "Met" : "Not met", r.rules[l]?.chip); check("A", s.n, l + ": reason shown", true, (r.rules[l]?.why ?? "").length > 10); }
      check("A", s.n, "Suggestion on screen", SUG[s.expected.suggestion], r.sug); await farid.screenshot({ path: `${SHOTS}/scenario-${String(s.n).padStart(2, "0")}.png`, fullPage: true });
      const text = await decide(farid, "I agree with the suggestion for this test."); check("A", s.n, "Decision recorded on screen", SUG[s.expected.suggestion].slice(11, -1).toLowerCase(), text.toLowerCase());
      await farid.goto(url); const d = await deadlines(farid); const e = s.expected.suggestion;
      check("A", s.n, "72-hour deadline on screen", e === "register" ? has("Not needed") : has("Due "), d.Commissioner); check("A", s.n, "7-day deadline on screen", e === "both" ? has("Starts when") : has("Not needed"), d["People affected"]);
      await siti.goto(BASE + "/my-reports"); const row = await siti.locator(".mr-list").innerText(); if (e === "register") check("A", s.n, "Reporter is told nobody needs to be told", has("No one must be told"), row);
      if (s.n === 1) { // the whole response, to the end
        await sendCommissioner(farid, najwa, url, code, nowKl()); const p = farid.locator("#notice-data_subjects"); await p.getByRole("button", { name: "Start the draft" }).click(); await p.getByLabel(/What happened/).waitFor();
        for (const l of [/What happened/, /What it could mean/, /What we have done/, /What you can do/, /Who to contact/]) await p.getByLabel(l).fill("Fictional text for this test."); await p.getByRole("button", { name: "Save draft" }).click(); await p.getByText(/saved/i).first().waitFor();
        await p.getByLabel(/Sent on/).fill(nowKl()); await p.getByLabel("How it was sent").selectOption("Email to each person"); await p.getByRole("button", { name: "Record as sent" }).click(); await p.locator(".ntc-sent").waitFor();
        await farid.getByRole("button", { name: "Nothing more to send" }).click(); await farid.getByRole("button", { name: "Yes, nothing more to send" }).click(); await farid.locator(".ip-clock .dash-dl b.ok").nth(2).waitFor(); await farid.goto(url + "?tab=tasks"); await farid.screenshot({ path: `${SHOTS}/before-close.png` });
        await farid.getByRole("button", { name: /Close/ }).first().click(); const yes = farid.getByRole("button", { name: /^Yes/ }); if (await yes.waitFor({ timeout: 1500 }).then(() => 1, () => 0)) await yes.click(); await farid.waitForTimeout(800);
        check("A", 1, "Whole response completed: incident closed", "closed", sql(`select status from public.incidents where code='${code}'`)); }
      if (s.n === 3) { // the facts change after a register-only decision
        await farid.goto(url); await unfold(farid, "exposed"); await farid.locator("#exposed").getByLabel(/People affected/).fill("5000"); await farid.locator("#exposed").getByRole("button", { name: "Save", exact: true }).click(); await farid.getByText(/Decision out of date/).first().waitFor();
        await siti.goto(BASE + "/my-reports"); const c = await siti.locator(".mr-list").innerText(); check("extra", 3, "Reporter's page after the decision went out of date", (a) => !a.includes("No one must be told"), c.slice(c.indexOf(s.title), c.indexOf(s.title) + 220).replace(/\n/g, " / ")); await siti.screenshot({ path: `${SHOTS}/stale-my-reports.png` }); }
    }, farid);
    await guard("access", 0, async () => { for (const u of ["/incidents", "/inventory", "/register", "/approvals", "/audit"]) { await siti.goto(BASE + u); check("access", 0, `Staff opening ${u}`, has("not found"), (await siti.locator("body").innerText()).toLowerCase()); }
      const anon = await (await browser.newContext()).newPage(); for (const u of ["/home", "/incidents", "/register"]) { await anon.goto(BASE + u); check("access", 0, `Signed out, opening ${u}`, "/sign-in", new URL(anon.url()).pathname); } }, siti); }
  }
  if (mode === "B") { // all 20 typed into the form, with the clock in April 2028 so that none is in the future
    const C = at("2028-04-10 09:00"); setClock(C); const W = 4; const todo = [...T]; const s0 = { exposed: { "Staff records": ["IC number", "Home address"] }, people: 10, physical: [false, "Not relevant to this test."], misuse: [false, "Not relevant to this test."] };
    await Promise.all(Array.from({ length: W }, async () => { const farid = await person(browser, "dp_lead", C), siti = await person(browser, "staff", C), najwa = await person(browser, "manager", C);
      for (let t; (t = todo.shift());) await guard("B", +t.n, async () => { const title = `Deadline time ${String(t.n).padStart(2, "0")}`; const { read, code } = await report(siti, { title, date: t.aware.slice(0, 10), time: t.aware.slice(11), type: "Other", sets: ["Staff records"] });
        check("B", +t.n, "Form reads back the due date", has(scr(t.due_72h)), read); const url = await open(farid, code, title); check("B", +t.n, "72-hour date on the incident page", `Overdue Was due ${scr(t.due_72h)}`, (await deadlines(farid)).Commissioner);
        await assess(farid, s0); await decide(farid, "Decision for the timing test."); await sendCommissioner(farid, najwa, url, code, t.commissioner_sent.replace(" ", "T")); await farid.goto(url); const d = await deadlines(farid);
        check("B", +t.n, "Commissioner notice shown as on time", `Sent ${scr(t.commissioner_sent)}`, d.Commissioner); check("B", +t.n, "7-day date on the incident page", has(`Was due ${scr(t.due_7d)}`), d["People affected"]); check("B", +t.n, "30-day date on the incident page", has(scr(t.due_30d)), d["Further information"]);
        if (["5", "10"].includes(t.n)) await farid.screenshot({ path: `${SHOTS}/deadline-${t.n}.png` }); }, farid); })); }
  if (mode === "C") { // alerts on screen, moving the clock (dated after part B, so its alerts are the newest: the page lists the latest 50)
    const base = at("2028-05-02 09:00"), due = base + 72 * 3.6e6; setClock(base + 6e5); const siti = await person(browser, "staff", base + 6e5); const { code } = await report(siti, { title: "Alert test", date: "2028-05-02", time: "09:00", type: "Other", sets: [] });
    for (const [label, d, f, m] of [["24 h 1 min before", -24 * 60 - 1, 0, 0], ["23 h 59 min before", -24 * 60 + 1, "is due in under 24 hours", 0], ["6 h 1 min before", -361, "is due in under 24 hours", 0], ["5 h 59 min before", -359, "is due in under 6 hours", 0], ["1 min after", 1, "is OVERDUE", "is OVERDUE"]]) {
      setClock(due + d * 6e4); sql("select private.generate_alerts()"); for (const [role, want] of [["dp_lead", f], ["manager", m]]) await guard("C", label, async () => { const p = await person(browser, role, due + d * 6e4); await p.goto(BASE + "/notifications"); const lines = (await p.locator(".ntf-msg").allInnerTexts()).filter((x) => x.includes(`${code}: Commissioner notice`)); check("C", label, `${role} newest alert`, want ? has(want) : "none", lines[0] ?? "none"); if (d === 1) await p.screenshot({ path: `${SHOTS}/alerts-${role}.png` }); await p.context().close(); }); }
    setClock(Date.now()); }
  await browser.close(); fs.writeFileSync(`/tmp/pdpa-web/out-${mode}.json`, JSON.stringify(out, null, 1)); const by = {}; for (const c of out) { by[c.part] ??= [0, 0]; by[c.part][c.result === "PASS" ? 0 : 1]++; } console.log(mode, by, Math.round((Date.now() - t0) / 1000) + "s");
})();
