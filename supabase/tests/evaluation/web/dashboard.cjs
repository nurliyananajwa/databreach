// RO3 dashboard: with 500 incidents, compares every figure on the pages with a direct SQL count, and times the pages.
// The SQL reads the tables themselves, not the functions the pages use. Run after seed-500.cjs.
const { chromium } = require("playwright"), { execFileSync } = require("node:child_process"), fs = require("node:fs");
const BASE = "http://localhost:3100", DIR = "/tmp/pdpa-web", SHOTS = `${DIR}/shots`; fs.mkdirSync(SHOTS, { recursive: true });
const sql = (q) => execFileSync("psql", ["-h", `${DIR}/run`, "-p", "54332", "-U", "postgres", "-d", "pdpa", "-XqAt", "-c", q], { encoding: "utf8" }).trim();
const one = (q) => Number(sql(q)), num = (t) => Number((String(t).match(/-?[\d,]+/) ?? ["NaN"])[0].replace(/,/g, ""));
const out = [], check = (page, who, what, e, a) => { out.push({ page, who, figure: what, sql: e, screen: a, result: String(e) === String(a) ? "PASS" : "FAIL" }); };
const role = { dp_lead: "Compliance Officer", manager: "Manager", staff: "Staff" };
async function person(browser, r) { const p = await (await browser.newContext({ viewport: { width: 1366, height: 900 }, timezoneId: "Asia/Kuala_Lumpur" })).newPage(); p.setDefaultTimeout(15000);
  await p.goto(BASE + "/sign-in"); await p.getByRole("button", { name: /Use a demo account/ }).click(); await p.getByLabel("Demo account").selectOption(r); await p.getByRole("button", { name: "Sign in", exact: true }).click(); await p.waitForURL("**/home"); return p; }
const go = async (p, u) => { await p.goto(BASE + u, { waitUntil: "networkidle" }); };
const stats = async (p) => Object.fromEntries(await Promise.all((await p.locator(".hub-stats > div").all()).map(async (d) => [(await d.locator("dt").innerText()).toLowerCase(), (await d.locator("dd, small").allInnerTexts()).join(" ")])));

// ---- the same figures, straight from the tables
const I = "public.incidents i", OPEN = "i.status<>'closed'";
const RUN = `(select min(d.due_at) from public.deadlines d where d.incident_id=i.id and d.status='open' and not d.provisional)`;
// the newest decision, and whether the facts or the assessment moved on after it
const V = `with v as (select i.*, x.id d_id, x.notify_commissioner nc, x.notify_subjects ns,
  x.id is not null and not i.needs_reassessment and x.assessment_run=(select max(a.run_no) from public.assessments a where a.incident_id=i.id) cur,
  (select min(sent_at) from public.notifications n where n.incident_id=i.id and n.recipient='commissioner' and n.status='sent') csent,
  (select min(sent_at) from public.notifications n where n.incident_id=i.id and n.recipient='data_subjects' and n.status='sent') ssent,
  exists(select 1 from public.exposed_fields e where e.incident_id=i.id and e.sensitive_snapshot) sens,
  to_char(i.aware_at at time zone 'Asia/Kuala_Lumpur','YYYY-MM') m
  from public.incidents i left join lateral (select * from public.decisions d where d.incident_id=i.id order by decided_at desc limit 1) x on true) `;
const v = (e, w = "true") => one(`${V} select coalesce(${e},0) from v where ${w}`);
const TYPES = { unauthorised_access: "Hacking or unauthorised access", lost_stolen: "Lost or stolen device or paper", wrong_recipient: "Sent to the wrong person", accidental_disclosure: "Accidentally shared or published", malware: "Ransomware or malware", insider_misuse: "Misuse by an insider", other: "Other" };
const STAGES = { reported: "Reported", assessing: "Assessing", decided: "Decided", notified: "Notified", follow_up: "Follow-up", closed: "Closed" };

// What the Notifications box should say, from the bell at the top of the page
const bell = async (p) => { const n = Number(((await p.locator("[data-tour=bell]").getAttribute("aria-label")).match(/(\d+) unread/) ?? [])[1] ?? 0); return n ? `${n} unread` : "no count"; };
async function compare(p, r) {
  const who = role[r]; let headline;
  // Home
  await go(p, "/home"); const body = (await p.locator("main").innerText()).replace(/\s+/g, " ");
  await p.screenshot({ path: `${SHOTS}/dash-home-${r}.png`, fullPage: true });
  const all = body.match(/See all ([\d,]+) open incidents?/); if (r === "manager") check("Home", who, "Open incidents", one(`select count(*) from ${I} where ${OPEN}`), all ? num(all[1]) : "not shown");
  // Steps, by the incident page's own rule: a decision made before the facts or the assessment changed no longer counts, so that incident goes back to Assess or Decide
  const old = "status not in ('reported','closed') and d_id is not null and not cur"; const step = { Confirm: v("count(*)", "status='reported'"), Assess: v("count(*)", `status='assessing' or ${old} and needs_reassessment`), Decide: v("count(*)", `${old} and not needs_reassessment and status<>'assessing'`), Notify: v("count(*)", "status='decided' and cur and nc"), Done: v("count(*)", "cur and (status in ('notified','follow_up') or status='decided' and not nc)") };
  if (r === "manager") for (const d of await p.locator(".obs-bystep > div").all()) { const l = await d.locator("small").innerText(); check("Home", who, `Open incidents at step ${l}`, step[l], num(await d.locator("b").innerText())); }
  if (r === "dp_lead") {
    // The charts in the boxes: what a screen reader is told, the numbers printed on the chart, and whether heights match the numbers
    const chart = async (t) => { const c = p.locator(`.fp-box[href="${t}"]`), svg = c.locator("div.hc"); return { head: (await c.locator(".fp-num").innerText()).replace(/\s+/g, " ").trim(), label: await svg.getAttribute("aria-label"), c, svg, printed: (await svg.locator(".hc-pt b, .hc-fill > b").allTextContents()).join(",") }; };
    const steps = await chart("/incidents"), LATE = "(select min(d.due_at) from public.deadlines d where d.incident_id=v.id and d.status='open' and not d.provisional)<now()";
    const at = { Confirm: "status='reported'", Assess: `(status='assessing' or ${old} and needs_reassessment)`, Decide: `(${old} and not needs_reassessment and status<>'assessing')`, Notify: "(status='decided' and cur and nc)", Done: "(cur and (status in ('notified','follow_up') or status='decided' and not nc))" };
    const lateAt = Object.fromEntries(Object.entries(at).map(([l, w]) => [l, v("count(*)", `${w} and ${LATE}`)])), said = Object.fromEntries([...steps.label.matchAll(/([A-Z]\w+): (\d+)(?:, (\d+) late)?/g)].map((x) => [x[1], { n: Number(x[2]), late: Number(x[3] ?? 0) }]));
    for (const l of Object.keys(at)) { check("Home", who, `Open incidents at step ${l}`, step[l], said[l]?.n ?? "not shown"); check("Home", who, `Past a time limit at step ${l}`, lateAt[l], said[l]?.late ?? "not shown"); }
    check("Home", who, "Step chart, numbers printed on the columns", Object.values(step).join(","), steps.printed); check("Home", who, "Step chart, open incidents in the heading", one(`select count(*) from ${I} where ${OPEN}`), num(steps.head));
    // Heights are measured on the page. The tallest column fills 86% of its track; a small one is never drawn under 14%, so its number can be read
    const drawn = await steps.svg.evaluate((e) => [...e.querySelectorAll(".hc-track")].map((t) => { const h = (x) => (x ? x.getBoundingClientRect().height : 0), c = t.querySelector(".hc-fill"); return { n: 100 * h(c) / h(t), ok: h(c.querySelector("i.ok")), late: h(c.querySelector("i.late")) }; })), most = Math.max(...Object.values(step));
    check("Home", who, "Step chart, column heights (within 1.5% of the track)", true, Object.values(step).every((n, k) => Math.abs(drawn[k].n - (n ? Math.max(14, 86 * n / most) : 0)) <= 1.5));
    check("Home", who, "Step chart, late part of each column (within 3%)", true, Object.keys(at).every((l, k) => { const c = drawn[k], t = c.ok + c.late; return t ? Math.abs(c.late / t - lateAt[l] / step[l]) <= 0.03 : !step[l]; }));
    // (the workflow tests move the clock forward, so a few of their incidents are dated after today: they count in this month)
    const area = await chart("/reports"), six = sql(`${V}, c as (select g, to_char(g,'YYYY-MM') m from generate_series(date_trunc('month', now() at time zone 'Asia/Kuala_Lumpur')-interval '5 months', date_trunc('month', now() at time zone 'Asia/Kuala_Lumpur'), '1 month') g) select string_agg(to_char(g,'Mon')||': '||(select count(*) from v where least(v.m, to_char(now() at time zone 'Asia/Kuala_Lumpur','YYYY-MM'))=c.m), ', ' order by g) from c`), ns = [...six.matchAll(/: (\d+)/g)].map((x) => Number(x[1]));
    check("Home", who, "Breaches begun in each of the last 6 months", six, area.label.replace("Sept:", "Sep:")); check("Home", who, "Month chart, heading", `${ns.reduce((a, b) => a + b, 0)} breaches in 6 months`, area.head);
    check("Home", who, "Month chart, numbers printed on the points", ns.filter(Boolean).join(","), area.printed);
    const high = await area.svg.evaluate((e) => { const b = e.querySelector("svg").getBoundingClientRect(); return { h: b.height, y: [...e.querySelectorAll(".hc-pt")].map((c) => { const r = c.getBoundingClientRect(); return r.top + r.height / 2 - b.top; }) }; }), peak = Math.max(...ns), up = high.y.map((y) => Math.max(...high.y) - y), span = Math.max(...up);
    check("Home", who, "Month chart, heights of the points (within 1.5 pixels)", true, ns.every((n, k) => Math.abs(up[k] - span * (n - Math.min(...ns)) / (peak - Math.min(...ns))) <= 1.5));
    // Breach register box: Commissioner notices
    const IN = "csent<=aware_at+interval '72 hours'", LATER = "csent>aware_at+interval '72 hours'", OVER = "status<>'closed' and csent is null and aware_at+interval '72 hours'<now() and (d_id is null or not cur or nc)", n3 = [IN, LATER, OVER].map((w) => v("count(*)", w)), tot = n3[0] + n3[1] + n3[2], reg = p.locator('.fp-box[href="/register"]');
    check("Home", who, "Register box, notices sent within 72 hours", `${Math.floor(100 * n3[0] / tot)}% sent within 72 hours · ${n3[0]} of ${tot}`, (await reg.locator(".fp-num").innerText()).replace(/\s+/g, " ").trim()); check("Home", who, "Register box, on time, late, overdue", n3.join(","), (await reg.locator(".hc-bars b").allInnerTexts()).join(",")); check("Home", who, "Register box, what a screen reader is told", `Sent on time: ${n3[0]}, Sent late: ${n3[1]}, Overdue, not sent: ${n3[2]}`, await reg.locator(".hc-bars").getAttribute("aria-label"));
    const bars = await reg.locator(".hc-bars li > i").evaluateAll((x) => x.map((e) => e.firstElementChild.getBoundingClientRect().width / e.getBoundingClientRect().width)); check("Home", who, "Register box, length of the bars (within 2%)", true, bars.every((w, k) => Math.abs(w - n3[k] / Math.max(...n3)) <= 0.02));
  }
  const due = sql(`select i.code from public.deadlines d join ${I} on i.id=d.incident_id where d.type='commissioner_72h' and d.status='open' order by d.due_at limit 1`); check("Home", who, "Most urgent Commissioner deadline", due, ((await p.locator(r === "manager" ? ".obs-deadline .sub" : ".fp-what small").innerText()).match(/INC-\d+/) ?? ["not shown"])[0]);
  const late = one("select count(*) from public.tasks where completed_at is null and due_at<now()"); if (r === "manager") check("Home", who, "Says that a task is overdue", late > 0, /A task is overdue|tasks are overdue/.test(body));
  if (r === "dp_lead") {
    // The front page: the small count in each box, and the boxes themselves
    const box = async (l) => { const b = p.locator(".fp-box", { has: p.locator("b", { hasText: new RegExp(`^${l}$`) }) }); if (await b.locator(".fp-num").count()) return (await b.locator(".fp-num").innerText()).replace(/\s+/g, " ").trim(); return (await b.locator("small").count()) ? (await b.locator("small").innerText()).trim() : "no count"; };
    const n1 = one(`select count(*) from ${I} where ${OPEN}`), n2 = one(`select count(*) from ${I} where ${OPEN} and ${RUN}<now()`), t1 = one("select count(*) from public.tasks where completed_at is null"), d1 = one("select count(*) from public.data_sets where status='active'"), d2 = one("select count(*) from public.data_sets where status='active' and owner_id is null");
    check("Home", who, "Incidents box", n1 ? `${n1} open${n2 ? ` · ${n2} overdue` : ""}` : "0 open · nothing waiting", await box("Incidents")); check("Home", who, "Tasks box", t1 ? `${t1} open${late ? ` · ${late} overdue` : ""}` : "None open", await box("Tasks"));
    check("Home", who, "Data inventory box", d2 ? `${d2} of ${d1} with no owner` : `${d1} data set${d1 === 1 ? "" : "s"}`, await box("Data inventory"));
    // Unread alerts something can still be done about, the rule the bell at the top of the same page follows
    check("Home", who, "Notifications box, same number as the bell on the same page", await bell(p), await box("Notifications"));
    const live = one("select count(*) from public.alerts a join auth.users u on u.id=a.user_id left join public.incidents i on i.id=a.incident_id left join public.deadlines d on d.id=a.deadline_id where u.email='lead@test.local' and a.read_at is null and coalesce(i.status,'')<>'closed' and (d.id is null or d.status='open')"); check("Home", who, "Notifications box, unread alerts something can still be done about", live ? `${live} unread` : "no count", await box("Notifications"));
    check("Home", who, "Other open breaches", `${n1 - 1} more open breach${n1 === 2 ? "" : "es"}`, (await p.locator(".fp-head .lh-link").innerText()).trim());
    check("Home", who, "One box for each page this role can open", "Incidents, Breach register, Reports, Report a breach, Data inventory, Tasks, Notifications, Settings", (await p.locator(".fp-box").evaluateAll((x) => x.map((e) => e.querySelector("b").textContent))).join(", "));
    for (const [l, u] of await p.locator(".fp-box").evaluateAll((x) => x.map((e) => [e.querySelector("b").textContent, e.getAttribute("href")]))) { await go(p, u); check("Home", who, `Box "${l}" opens its page`, `${u}, no error`, `${new URL(p.url()).pathname}${/Couldn.t load|not found|went wrong/i.test(await p.locator("main").innerText()) ? ", error" : ", no error"}`); }
    await go(p, "/home"); headline = (await p.locator(".fp-time b").innerText()).trim();
  } else {
    check("Home", who, "Notices to approve", one("select count(*) from public.notifications where status='pending_approval'"), num((body.match(/([\d,]+) ?to approve/) ?? [])[1] ?? 0)); check("Home", who, "Active members", one("select count(*) from public.profiles p where is_active and org_id=(select id from public.organisations where name like 'Teras%')"), num((body.match(/(\d+) active member/) ?? [])[1]));
  }
  // Incidents
  await go(p, "/incidents"); let s = await stats(p); await p.screenshot({ path: `${SHOTS}/dash-incidents-${r}.png` });
  check("Incidents", who, "Open", one(`select count(*) from ${I} where ${OPEN}`), num(s.open)); check("Incidents", who, "Overdue", one(`select count(*) from ${I} where ${OPEN} and ${RUN}<now()`), num(s.overdue));
  check("Incidents", who, "Not assessed", one(`select count(*) from ${I} where status='reported'`), num(s["not assessed"])); check("Incidents", who, "Decided", one(`select count(*) from ${I} where status in ('decided','notified','follow_up')`), num(s.decided));
  const list = await p.locator(".inc-list > li").allInnerTexts(); if (r === "dp_lead") check("Home", who, "Time on the most urgent breach, same as on the Incidents page", ((list.find((x) => x.includes(due)) ?? "").replace(/\s+/g, " ").match(/[\d]+ (?:days|h) (?:overdue|left)/) ?? ["not listed"])[0], headline); check("Incidents", who, "Decision out of date (marked in the list, where no deadline has passed)", v("count(*)", `status<>'closed' and d_id is not null and not cur and not coalesce((select min(d.due_at) from public.deadlines d where d.incident_id=v.id and d.status='open' and not d.provisional)<now(),false)`), list.filter((x) => x.includes("Decision out of date")).length);
  check("Incidents", who, "Rows that say \"No deadline\"", v("count(*)", `status<>'closed' and d_id is null and not exists(select 1 from public.deadlines d where d.incident_id=v.id and d.status='open' and not d.provisional)`), list.filter((x) => x.includes("No deadline")).length);
  for (const [t, l] of Object.entries(TYPES)) { const row = p.locator(".inc-types > div", { has: p.getByText(l, { exact: true }) }); check("Incidents", who, `Open, ${l}`, one(`select count(*) from ${I} where ${OPEN} and incident_type='${t}'`), (await row.count()) ? num(await row.locator("dd").innerText()) : 0); }
  await go(p, "/incidents?view=closed"); check("Incidents", who, "Closed", one(`select count(*) from ${I} where status='closed'`), await p.locator(".inc-list > li").count());
  // Register
  await go(p, "/register"); s = await stats(p); await p.screenshot({ path: `${SHOTS}/dash-register-${r}.png` });
  check("Register", who, "Breaches recorded", one(`select count(*) from ${I}`), num(s["breaches recorded"])); check("Register", who, "Rows in the register", one(`select count(*) from ${I}`), await p.locator(".reg-table tbody tr:not(.reg-extra)").count());
  check("Register", who, "Told in time", v("count(*)", "csent<=aware_at+interval '72 hours'"), num(s["told in time"])); check("Register", who, "Told in time, out of", v("count(*)", "cur and nc"), num(s["told in time"].split("of")[1]));
  for (const [view, label, w] of [["notified", "Notified", "csent is not null or ssent is not null"], ["register", "Register only", "cur and not nc and not ns"]]) { await go(p, `/register?view=${view}`); check("Register", who, `${label} (view)`, v("count(*)", w), await p.locator(".reg-table tbody tr:not(.reg-extra)").count()); }
  // Audit log (Manager only)
  if (r === "manager") {
    await go(p, "/audit"); s = await stats(p); const org = "org_id='00000000-0000-0000-0000-0000000000a1' and table_name<>'deadlines'", month = `${org} and created_at>now()-interval '30 days'`;
    check("Audit log", who, "Changes in the last 30 days", one(`select count(*) from public.audit_log where ${month}`), num(s["last 30 days"]));
    check("Audit log", who, "People who made changes in the last 30 days", one(`select count(distinct actor_id) from public.audit_log where ${month}`), num(s["people who changed things"]));
    check("Audit log", who, "Changes in the last 24 hours", one(`select count(*) from public.audit_log where ${org} and created_at>now()-interval '1 day'`), num(s["last 24 hours"]));
  }
  // Tasks
  await go(p, "/tasks"); s = await stats(p); check("Tasks", who, "Open tasks", one("select count(*) from public.tasks where completed_at is null"), num(s.open));
  check("Tasks", who, "Overdue tasks", late, num(s.overdue)); check("Tasks", who, "Finished tasks", one("select count(*) from public.tasks where completed_at is not null"), num(s.done));
  // Reports: this year (what it opens with), then the last 36 months
  const y = sql("select to_char(now() at time zone 'Asia/Kuala_Lumpur','YYYY')"), thisM = sql("select to_char(now() at time zone 'Asia/Kuala_Lumpur','YYYY-MM')");
  for (const [name, url, from] of [["Reports, this year", "/reports", `${y}-01`], ["Reports, three years", `/reports?from=${y - 2}-01&to=${thisM}`, `${y - 2}-01`]]) {
    await go(p, url); const w = `m between '${from}' and '${thisM}'`, m = (await p.locator("main").innerText()).replace(/\s+/g, " "); if (url === "/reports") await p.screenshot({ path: `${SHOTS}/dash-reports-${r}.png`, fullPage: true });
    s = await stats(p); const g = (t, re) => num((t.match(re) ?? [])[1]), told = s["commissioner told in time"];
    const kinds = Object.fromEntries(await p.locator(".reg-kinds li").evaluateAll((x) => x.map((e) => [e.textContent.replace(/^[\d,]+/, ""), e.querySelector("b").textContent])));
    check(name, who, "Incidents", v("count(*)", w), num(s.incidents)); check(name, who, "Open", v("count(*)", `${w} and status<>'closed'`), g(s.incidents, /([\d,]+) open/)); check(name, who, "Closed", v("count(*)", `${w} and status='closed'`), g(s.incidents, /([\d,]+) closed/));
    check(name, who, "Commissioner told in time", v("count(*)", `${w} and csent<=aware_at+interval '72 hours'`), num(told)); check(name, who, "Commissioner notice required", v("count(*)", `${w} and cur and nc`), g(told, /of ([\d,]+) required/));
    check(name, who, "Told late", v("count(*)", `${w} and csent>aware_at+interval '72 hours'`), num((told.match(/([\d,]+) late/) ?? [])[1] ?? 0)); check(name, who, "Not told yet", v("count(*)", `${w} and cur and nc and csent is null`), (m.match(/([\d,]+) not (?:told )?yet|Not yet: ([\d,]+)/i) ?? []).slice(1).find(Boolean) ?? "not shown");
    check(name, who, "Decision pending or out of date", v("count(*)", `${w} and not coalesce(cur,false)`), num(Object.entries(kinds).find(([k]) => /not decided|pending|out of date/i.test(k))?.[1])); check(name, who, "Register only", v("count(*)", `${w} and cur and not nc and not ns`), num(kinds["Register only"]));
    check(name, who, "People affected", v("sum(individuals_affected)", w), num(s["people affected"])); check(name, who, "Sensitive data", v("count(*)", `${w} and sens`), num(s["sensitive data"]));
    const table = async (cap) => Object.fromEntries(await p.locator("figure table", { hasText: cap }).locator("tr").evaluateAll((x) => x.map((e) => [e.children[0].textContent, e.children[1].textContent])));
    const months = Object.values(await table("Incidents by month")).map(Number), want = sql(`${V}, c as (select to_char(g,'YYYY-MM') m from generate_series('${from}-01'::date,'${thisM}-01'::date,'1 month') g) select string_agg((select count(*) from v where v.m=c.m)::text, ',' order by c.m) from c`); check(name, who, "Every month in the chart", want, months.join(","));
    const types = Object.fromEntries(await p.locator(".rpt-bars > div").evaluateAll((x) => x.map((e) => [e.querySelector("dt").textContent, e.querySelector("dd").textContent]))); for (const [t, l] of Object.entries(TYPES)) check(name, who, `Type: ${l}`, v("count(*)", `${w} and incident_type='${t}'`), num(types[l] ?? 0));
    const cells = await p.locator(".rpt-matrix tbody tr").evaluateAll((x) => x.map((e) => [...e.querySelectorAll("td")].map((c) => c.textContent).join(","))); for (const [k, t] of Object.keys(TYPES).entries()) check(name, who, `Type and stage row: ${TYPES[t]}`, [...Object.keys(STAGES).map((st) => v("count(*)", `${w} and incident_type='${t}' and status='${st}'`)), v("count(*)", `${w} and incident_type='${t}'`)].join(","), cells[k]);
    for (const [st, l] of Object.entries(STAGES)) check(name, who, `Stage: ${l}`, v("count(*)", `${w} and status='${st}'`), num(await p.locator(".rpt-stages li", { hasText: l }).locator("b").innerText()));
  }
  // Inventory
  await go(p, "/inventory"); s = await stats(p); check("Inventory", who, "Active data sets", one("select count(*) from public.data_sets where status='active'"), num(s["active data sets"])); check("Inventory", who, "With sensitive data", one("select count(distinct data_set_id) from public.data_fields where is_sensitive"), num(s["with sensitive data"]));
  check("Inventory", who, "Without an owner", one("select count(*) from public.data_sets where status='active' and owner_id is null"), num(s["without an owner"])); check("Inventory", who, "Fields listed", one("select count(*) from public.data_fields"), num(s["fields listed"]));
}

// The main panel in every situation, and whether Home fits a 1440 by 900 screen. All but the chosen incidents are closed by hand for each look, then put back.
async function states(p) {
  const who = role.dp_lead, one1 = (w) => sql(`${V} select id from v where status<>'closed' and ${w} order by aware_at desc limit 1`), text = async (l) => (await p.locator(l).innerText()).replace(/\s+/g, " ").trim(), R = "set session_replication_role=replica; ";
  const sent = "csent is not null";
  const DL = (t, c) => `exists(select 1 from public.deadlines d where d.incident_id=v.id and d.type='${t}' and ${c})`;
  const skip = p.getByText("Skip tour"); await go(p, "/home"); await p.waitForTimeout(800); if (await skip.count()) await skip.click();
  // Two situations the 500 incidents don't contain, made through the system's own actions: every follow-up done but not closed, and then the facts changed again
  const lastOnly = `${sent} and cur and ${DL("followup_30d", "d.status='open' and not d.provisional")} and not ${DL("subjects_7d", "d.status='open'")}`, asFarid = (q) => sql(`begin; select set_config('request.jwt.claims', jsonb_build_object('sub',(select id from auth.users where email='lead@test.local'),'role','authenticated')::text, true); set local role authenticated; ${q}; commit;`);
  const finished = one1(lastOnly); asFarid(`select public.mark_followup_done('${finished}')`); const changed = one1(lastOnly); asFarid(`select public.mark_followup_done('${changed}')`); asFarid(`select public.confirm_exposure('${changed}', (select array_agg(data_field_id) from public.exposed_fields where incident_id='${changed}'), 1500)`);
  const near = one1(DL("commissioner_72h", "d.status='open' and d.due_at>now()+interval '24 hours'")), soon = { [near]: `update public.incidents set aware_at=now()-interval '71 hours 50 minutes' where id='${near}'; update public.deadlines set due_at=now()+interval '10 minutes' where incident_id='${near}' and type='commissioner_72h'` };
  const quiet = "cur and not nc and not ns", none1 = one1(quiet), moved = sql(`${V} select id from v where status<>'closed' and ${quiet} and id<>'${none1}' order by aware_at desc limit 1`); if (moved) asFarid(`select public.confirm_exposure('${moved}', (select array_agg(data_field_id) from public.exposed_fields where incident_id='${moved}'), 5000)`);
  const SAYS = { "Everything sent, not closed yet": "All notices sent", "No notice needed": "No notice needed", "Everything sent, then the facts changed": "No time limit running" };
  const cases = [["Commissioner notice overdue", one1(DL("commissioner_72h", "d.status='open' and d.due_at<now()"))], ["Commissioner notice, over 24 h left", one1(DL("commissioner_72h", "d.status='open' and d.due_at>now()+interval '24 hours'"))],
    ["People affected still to be told", one1(`${sent} and ${DL("subjects_7d", "d.status='open' and not d.provisional")}`)], ["Only further information left", one1(`${sent} and ${DL("followup_30d", "d.status='open' and not d.provisional")} and not ${DL("subjects_7d", "d.status='open'")}`)],
    ["Everything sent, not closed yet", finished], ["No notice needed", none1], ["No notice needed, then the facts changed", moved], ["Everything sent, then the facts changed", changed], ["Commissioner notice, 10 minutes left", near]];
  sql("drop table if exists private.i0, private.d0, private.t0; create table private.i0 as select id, status, closed_at, aware_at from public.incidents; create table private.d0 as select id, status, due_at from public.deadlines; create table private.t0 as select id, completed_at from public.tasks");
  const back = () => sql(`${R}update public.incidents i set status=b.status, closed_at=b.closed_at, aware_at=b.aware_at from private.i0 b where b.id=i.id; update public.deadlines d set status=b.status, due_at=b.due_at from private.d0 b where b.id=d.id; update public.tasks t set completed_at=b.completed_at from private.t0 b where b.id=t.id`);
  const keep = (where) => { back(); sql(`${R}update public.incidents set status='closed', closed_at=now() where status<>'closed' and not (${where}); update public.deadlines d set status='not_required' where status='open' and exists(select 1 from public.incidents i where i.id=d.incident_id and i.status='closed'); update public.tasks set completed_at=now() where completed_at is null and incident_id in (select id from public.incidents where status='closed')`); };
  const over = () => p.evaluate(() => { const e = document.scrollingElement; return [Math.max(0, e.scrollHeight - innerHeight), Math.max(0, e.scrollWidth - innerWidth)].join(","); });
  try {
    const all = one(`select count(*) from ${I} where ${OPEN}`);
    for (const n of [0, 1, 2, 3, all]) { keep(n === all ? "true" : `id in (select id from private.i0 where status<>'closed' order by (select aware_at from public.incidents x where x.id=i0.id) desc limit ${n})`);
      for (const [w, h] of [[1440, 900], [1366, 768], [390, 844]]) { await p.setViewportSize({ width: w, height: h }); await go(p, "/home"); const o = await over(); await p.screenshot({ path: `${SHOTS}/home-${n}-open-${w}.png`, fullPage: w < 500 });
        if (w === 1440) check("Home", who, `Fits a 1440 by 900 screen with ${n} open (pixels to scroll down, sideways)`, "0,0", o); else { check("Home", who, `No sideways scrolling at ${w} wide with ${n} open`, "0", o.split(",")[1]); console.log(`${n} open, ${w}x${h}: scrolls ${o.split(",")[0]} px`); } }
      await p.setViewportSize({ width: 1440, height: 900 }); await go(p, "/home");
      check("Home", who, `${n} open: the link to the others`, n < 2 ? "none" : `${n - 1} more open breach${n === 2 ? "" : "es"}`, (await p.locator(".fp-head .lh-link").count()) ? await text(".fp-head .lh-link") : "none"); check("Home", who, `${n} open: Incidents box`, `${n} open`, (await text('.fp-box[href="/incidents"] .fp-num')).split(" · ")[0]);
      check("Home", who, `${n} open: Notifications box, same number as the bell`, await bell(p), (await p.locator('.fp-box[href="/notifications"] small').count()) ? await text('.fp-box[href="/notifications"] small') : "no count");
      if (!n) { check("Home", who, "0 open: what it says", "No open breach", await text(".fp-what small")); check("Home", who, "0 open: the button", "Report a breach", await text(".fp-row .dash-cta")); } }
    for (const [k, [what, id]] of cases.entries()) { if (!id) { console.log("no such incident:", what); continue; } keep(`id='${id}'`); if (what.includes("10 minutes")) sql(R + soon[id]); await go(p, "/home"); await p.screenshot({ path: `${SHOTS}/home-case-${k}.png` });
      const run = sql(`select d.type||'|'||d.due_at from public.deadlines d where d.incident_id='${id}' and d.status='open' and not d.provisional order by d.type<>'commissioner_72h', d.due_at limit 1`).split("|"), at = `'${run[1]}'::timestamptz`;
      check("Home", who, `${what}: code`, sql(`select code from public.incidents where id='${id}'`), ((await text(".fp-what small")).match(/INC-\d+/) ?? ["none"])[0]);
      const big = run[1] ? sql(`select (case when h>=96 then floor(h/24)||' days' when h>=1 then h||' h' else 'Under 1 h' end)||case when ${at}<now() then ' overdue' else ' left' end from (select floor(abs(extract(epoch from ${at}-now()))/3600) h) x`) : null; if (big) check("Home", who, `${what}: time left`, big, await text(".fp-time b")); else console.log(what, "|", await text(".fp-row"));
      if (run[1]) check("Home", who, `${what}: which notice`, { commissioner_72h: "Commissioner notice", subjects_7d: "Notice to the people affected", followup_30d: "Further information" }[run[0]], await text(".fp-time small"));
      if (SAYS[what]) check("Home", who, `${what}: what it says`, SAYS[what], await text(".fp-time b"));
      const stp = one(`${V} select case when status='reported' then 1 when d_id is not null and not cur and needs_reassessment or status='assessing' and d_id is null then 2 when d_id is not null and not cur then 3 when status='decided' and nc then 4 else 5 end from v where id='${id}'`), B = ["Confirm what was exposed", "Assess the harm", "", "Notify"]; check("Home", who, `${what}: the four steps`, ["Confirm", "Assess", "Decide", "Notify"].map((l, k) => l + (k < stp - 1 ? ", done" : k === stp - 1 ? ", current step" : "")).join(" | "), (await p.locator(".fp-steps li").allTextContents()).join(" | ")); check("Home", who, `${what}: step`, stp < 5 ? `Step ${stp} of 4` : "All four steps done", (await text(".fp-what small")).split(" · ")[1]); if (stp < 5 && B[stp - 1]) check("Home", who, `${what}: button`, B[stp - 1], await text(".fp-row .dash-cta")); }
  } finally { back(); sql("drop table private.i0, private.d0, private.t0"); await p.setViewportSize({ width: 1366, height: 900 }); }
}

// How many unread alerts Home and the bell count, against a direct count. Alerts are added by hand for this, and removed after.
async function unread(p, m) {
  const who = role.dp_lead, me = sql("select id from auth.users where email='lead@test.local'"), box = p.locator('.fp-box[href="/notifications"] small'), dead = "(select id from public.incidents where status='closed' limit 1)";
  sql(`drop table if exists private.a0; create table private.a0 as select id from public.alerts where user_id='${me}' and read_at is null; update public.alerts set read_at=now() where id in (select id from private.a0)`);
  const add = (n, about) => n && sql(`insert into public.alerts (kind, user_id, incident_id, message, level, created_at) select 'task', '${me}', ${about}, 'Test alert '||case when ${about === dead} then 'old ' else '' end||g, (select level from public.alerts limit 1), now()-g*interval '1 minute'-case when ${about === dead} then interval '0' else interval '3 hours' end from generate_series(1,${n}) g`);
  try {
    for (const [closed, live] of [[0, 0], [0, 1], [0, 20], [0, 21], [0, 200], [0, 201], [150, 1], [250, 1], [250, 30]]) {
      sql("delete from public.alerts where message like 'Test alert %'"); add(closed, dead); add(live, "(select id from public.incidents where status<>'closed' limit 1)"); await go(p, "/home");
      const what = `${live} unread to act on${closed ? `, after ${closed} unread about a closed incident` : ""}`, b = Number(((await p.locator("[data-tour=bell]").getAttribute("aria-label")).match(/(\d+) unread/) ?? [])[1] ?? 0);
      check("Home", who, `${what}: Notifications box`, live ? `${live} unread` : "no count", (await box.count()) ? (await box.innerText()).trim() : "no count"); check("Home", who, `${what}: the bell`, live, b);
      await p.locator("[data-tour=bell]").click(); await p.locator(".bell-list, .bell-empty").first().waitFor(); check("Bell preview", who, `${what}: rows, newest first`, live ? Array.from({ length: Math.min(6, live) }, (_, k) => `Test alert ${k + 1}`).join(" | ") : "You're all caught up", live ? (await p.locator(".bell-txt > span").allInnerTexts()).map((x) => x.replace(/^INC-\d+ · /, "")).join(" | ") : await p.locator(".bell-empty b").innerText()); await p.keyboard.press("Escape");
    }
    // Alerts about a saved report have no incident. Made through the system's own actions: Farid prepares a report, Najwa sends it back.
    sql("delete from public.alerts where message like 'Test alert %'"); const as = (mail, q) => sql(`begin; select set_config('request.jwt.claims', jsonb_build_object('sub',(select id from auth.users where email='${mail}'),'role','authenticated')::text, true); set local role authenticated; ${q}; commit;`), ring = async (x) => { await go(x, "/home"); return Number(((await x.locator("[data-tour=bell]").getAttribute("aria-label")).match(/(\d+) unread/) ?? [])[1] ?? 0); };
    const before = await ring(m), id = (as("lead@test.local", "select public.prepare_report(current_date-30, current_date, null, null, 'For the test')"), sql("select id from public.reports order by prepared_at desc limit 1"));
    check("Home", role.manager, "A report waits for approval: the bell goes up by one", before + 1, await ring(m));
    as("manager@test.local", `select public.return_report('${id}', 'Please add more detail')`); check("Home", who, "A report was sent back: the bell", 1, await ring(p)); check("Home", who, "A report was sent back: Notifications box", "1 unread", (await box.count()) ? (await box.innerText()).trim() : "no count");
    await p.locator("[data-tour=bell]").click(); await p.locator(".bell-list").waitFor(); check("Bell preview", who, "A report was sent back: the row", `/reports/${id} DBR sent back`, (await p.locator(".bell-row").evaluateAll((x) => x.map((e) => `${e.getAttribute("href")} ${/^Report DBR.* sent back/.test(e.querySelector(".bell-txt > span").textContent) ? "DBR sent back" : e.textContent}`))).join(" | "));
    await p.locator(".bell-row").click(); await p.waitForURL(`**/reports/${id}`); check("Bell preview", who, "A report was sent back: the row opens the report", "opened, preview closed", `${/not found|went wrong/i.test(await p.locator("main").innerText()) ? "error" : "opened"}, preview ${(await p.locator(".bell-panel").count()) ? "open" : "closed"}`);
    // Titles, for tasks made and finished through the system's own actions
    const sib = sql("select id from auth.users where email='staff@test.local'"), inc = sql("select id from public.incidents where status not in ('closed') order by aware_at desc limit 1"), boss = sql("select id from auth.users where email='manager@test.local'"), top = async (x) => { await go(x, "/home"); await x.locator("[data-tour=bell]").click(); await x.locator(".bell-list").waitFor(); const t = (await x.locator(".bell-txt b").first().innerText()).trim(); await x.keyboard.press("Escape"); return t; };
    as("lead@test.local", `select public.add_task('${inc}', 'Check the task done list', '${boss}', now()+interval '2 days')`); check("Bell preview", role.manager, 'A new task called "Check the task done list"', "New task", await top(m));
    sql(`update public.alerts set read_at=now() where user_id='${me}' and read_at is null`); as("lead@test.local", `select public.add_task('${inc}', 'Call the client', '${sib}', now()+interval '2 days')`); as("staff@test.local", `select public.complete_task((select id from public.tasks where title='Call the client' order by created_at desc limit 1))`); if (one(`select count(*) from public.alerts where user_id='${me}' and read_at is null`)) check("Bell preview", who, "A task given to someone is finished", "Task done", await top(p)); else console.log("no alert when a task is finished");
    // "Yesterday" must be yesterday in Malaysia, not simply 24 to 48 hours ago
    for (const h of [2, 20, 30, 47]) { sql(`delete from public.alerts where message like 'Test alert %' or report_id='${id}'`); sql(`update public.alerts set read_at=now() where user_id='${me}' and read_at is null`); sql(`insert into public.alerts (user_id, incident_id, message, level, created_at) select '${me}', (select id from public.incidents where status<>'closed' limit 1), 'Test alert 1', 'info', now()-interval '${h} hours'`); await go(p, "/home"); await p.locator("[data-tour=bell]").click(); await p.locator(".bell-list").waitFor();
      const days = one(`select (now() at time zone 'Asia/Kuala_Lumpur')::date-((now()-interval '${h} hours') at time zone 'Asia/Kuala_Lumpur')::date`), said = (await p.locator(".bell-row time").innerText()).trim(); check("Bell preview", who, `An alert from ${h} hours ago (${days} day${days === 1 ? "" : "s"} back in Malaysia) says when`, days === 0 ? `${h} h ago` : days === 1 ? "Yesterday" : sql(`select to_char((now()-interval '${h} hours') at time zone 'Asia/Kuala_Lumpur','FMDD Mon')`), said.replace("Sept", "Sep")); await p.keyboard.press("Escape"); }
  } finally { sql("delete from public.alerts where message like 'Test alert %'; update public.alerts set read_at=null where id in (select id from private.a0); drop table private.a0"); }
}

// The bell's preview with the 500 incidents, for each role: right rows, own alerts only, nothing marked read, every row opens, keyboard and phone.
async function preview(pages) {
  // Staff: only breaches where they still have a task to do, or that they reported and are still open (rule agreed on 24 Dec)
  const MAIL = { staff: "staff@test.local", dp_lead: "lead@test.local", manager: "manager@test.local" };
  for (const [r, p] of Object.entries(pages)) {
    const who = role[r], uid = sql(`select id from auth.users where email='${MAIL[r]}'`), LIVE = `public.alerts a left join public.incidents i on i.id=a.incident_id left join public.deadlines d on d.id=a.deadline_id where a.user_id='${uid}' and a.read_at is null and (a.incident_id is null or i.status<>'closed') and (d.id is null or d.status='open')${r === "staff" ? ` and (i.reported_by='${uid}' or exists(select 1 from public.tasks t where t.incident_id=i.id and t.assignee_id='${uid}' and t.completed_at is null))` : ""}`, unreadNow = () => sql("select count(*) from public.alerts where read_at is null");
    await go(p, "/home"); await p.waitForTimeout(800); const skip = p.getByText("Skip tour"); if (await skip.count()) await skip.click();
    const live = one(`select count(*) from ${LIVE}`), was = unreadNow(); check("Bell preview", who, "Bell, unread alerts something can still be done about", live, Number(((await p.locator("[data-tour=bell]").getAttribute("aria-label")).match(/(\d+) unread/) ?? [])[1] ?? 0));
    // Keyboard only: open, move in, move on, leave
    const on = () => p.evaluate(() => { const e = document.activeElement; return e.classList[0] ?? e.tagName; });
    await p.locator("[data-tour=bell]").focus(); await p.keyboard.press("Enter"); await p.locator(".bell-list, .bell-empty").first().waitFor(); check("Bell preview", who, "Keyboard: Enter opens it and moves to Close", "bell-x", await on());
    await p.keyboard.press("Tab"); check("Bell preview", who, "Keyboard: Tab goes to the first row", live ? "bell-row" : "bell-all", await on()); for (let k = 0; k < Math.min(6, live); k++) await p.keyboard.press("Tab"); check("Bell preview", who, "Keyboard: Tab reaches View all notifications after the rows", "bell-all", await on());
    const rows = await p.locator(".bell-row").evaluateAll((x) => x.map((e) => ({ m: e.querySelector(".bell-txt").textContent, href: e.getAttribute("href"), at: e.querySelector("time").dateTime })));
    // Many alerts are made at the same moment, so equal times may come in any order: compare the times, and that each row is one of this person's own live alerts
    check("Bell preview", who, "Times of the rows, newest first", sql(`select string_agg(t::text, ',' order by t desc) from (select trunc(extract(epoch from a.created_at),3) t from ${LIVE} order by a.created_at desc limit 6) x`), rows.map((x) => (Date.parse(x.at) / 1000).toFixed(3)).join(","));
    check("Bell preview", who, "Rows that are this person's own live alerts", rows.length, rows.filter((x) => sql(`select coalesce(i.code,'Report') from ${LIVE} and a.created_at='${x.at}'`).split("\n").some((c) => c && x.m.includes(c))).length);
    check("Bell preview", who, "Line under the rows", live > rows.length ? `Showing the newest ${Math.min(6, live)} of ${live} unread` : "none", (await p.locator(".bell-more").count()) ? (await p.locator(".bell-more").innerText()).trim() : "none");
    await p.screenshot({ path: `${SHOTS}/bell-${r}.png` }); await p.keyboard.press("Escape"); check("Bell preview", who, "Keyboard: Escape closes it and returns to the bell", "hub-bell, closed", `${await on()}, ${(await p.locator(".bell-panel").count()) ? "open" : "closed"}`);
    await p.locator("[data-tour=bell]").click(); await p.locator(".bell-panel").waitFor(); await p.mouse.click(300, 700); check("Bell preview", who, "Clicking elsewhere closes it", 0, await p.locator(".bell-panel").count());
    // phone
    if (new URL(p.url()).pathname !== "/home") await go(p, "/home"); await p.setViewportSize({ width: 390, height: 844 }); await go(p, "/home"); await p.locator("[data-tour=bell]").click(); await p.locator(".bell-list, .bell-empty").first().waitFor(); await p.waitForTimeout(300);
    check("Bell preview", who, "Phone, 390 wide: the panel is inside the screen and nothing scrolls sideways", "inside, 0", await p.evaluate(() => { const b = document.querySelector(".bell-panel").getBoundingClientRect(), l = document.querySelector(".bell-list"); return `${b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight ? "inside" : `outside ${[b.left, b.top, b.right, b.bottom].map(Math.round)}`}, ${Math.max(0, document.scrollingElement.scrollWidth - innerWidth) + (l ? Math.max(0, l.scrollWidth - l.clientWidth) : 0)}`; }));
    await p.screenshot({ path: `${SHOTS}/bell-${r}-phone.png` }); await p.keyboard.press("Escape"); await p.setViewportSize({ width: 1366, height: 900 });
    check("Bell preview", who, "Opening it marked nothing as read", was, unreadNow());
    const bad = []; for (const h of new Set(rows.map((x) => x.href))) { await go(p, h); if (new URL(p.url()).pathname !== new URL(h, BASE).pathname || /not found|went wrong|Couldn.t load/i.test(await p.locator("main").innerText())) bad.push(h); } check("Bell preview", who, "Rows whose page does not open", "none", bad.join(", ") || "none");
    await go(p, "/home"); await p.locator("[data-tour=bell]").click(); await p.locator(".bell-all").click(); await p.waitForURL("**/notifications"); check("Bell preview", who, "View all notifications", "Notifications", (await p.locator("main h1").innerText()).trim());
    const full = await p.locator(".ntf").evaluateAll((x) => x.map((e) => `${e.querySelector("time").dateTime} ${e.querySelector("a.ntf-go")?.getAttribute("href")}`)), oldest = full.at(-1)?.slice(0, 19) ?? ""; check("Bell preview", who, "Rows that lead somewhere else than on the Notifications page", 0, rows.filter((x) => x.at.slice(0, 19) > oldest && !full.includes(`${x.at} ${x.href}`)).length);
  }
}

// Time from asking for the page to the page being fully loaded, as a first visit (empty browser cache) and as a return visit.
async function time(browser) {
  const rows = [], med = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
  for (const delay of [0, 60]) { fs.writeFileSync(`${DIR}/delay`, `${delay}\n`);
    for (const r of ["dp_lead", "manager"]) { const p = await person(browser, r), cdp = await p.context().newCDPSession(p);
      for (const u of ["/home", "/incidents", "/register", "/reports"]) for (const first of [true, false]) { const load = [], shown = [];
        for (let k = 0; k < 10; k++) { if (first) await cdp.send("Network.clearBrowserCache"); await p.goto("about:blank"); await p.goto(BASE + u, { waitUntil: "load" });
          const t = await p.evaluate(() => new Promise((ok) => { const fin = () => { const n = performance.getEntriesByType("navigation")[0]; new PerformanceObserver((l) => { const e = l.getEntries(); ok({ load: n.loadEventEnd, lcp: e[e.length - 1].startTime }); }).observe({ type: "largest-contentful-paint", buffered: true }); }; setTimeout(fin, 60); }));
          load.push(t.load); shown.push(t.lcp); }
        rows.push({ page: u, who: role[r], database_delay_ms: delay, visit: first ? "first" : "return", loads: 10, median_ms: Math.round(med(load)), slowest_ms: Math.round(Math.max(...load)), main_content_median_ms: Math.round(med(shown)), main_content_slowest_ms: Math.round(Math.max(...shown)), under_2_s: Math.max(...load, ...shown) < 2000 ? "yes" : "no" }); }
      await p.context().close(); } }
  fs.writeFileSync(`${DIR}/delay`, "0\n"); return rows;
}
(async () => {
  const browser = await chromium.launch(), what = process.argv[2] ?? "all";
  if (what !== "time") { const p = await Promise.all(["dp_lead", "manager"].map((r) => person(browser, r))); await preview({ staff: await person(browser, "staff"), dp_lead: p[0], manager: p[1] }); if (what === "preview") { await unread(p[0], p[1]); } else if (what !== "unread") { await compare(p[0], "dp_lead"); await compare(p[1], "manager"); await states(p[0]); } if (what !== "preview") await unread(p[0], p[1]); fs.writeFileSync(`${DIR}/${process.argv[3] ?? "out-figures"}.json`, JSON.stringify(out, null, 1)); console.log("figures", out.filter((x) => x.result === "PASS").length, "of", out.length); for (const x of out.filter((x) => x.result === "FAIL")) console.log("FAIL", x.page, "|", x.who, "|", x.figure, "| SQL", x.sql, "| screen", x.screen); }
  if (!["figures", "unread", "preview"].includes(what)) { const rows = await time(browser); fs.writeFileSync(`${DIR}/out-times.json`, JSON.stringify(rows, null, 1)); console.table(rows); }
  await browser.close();
})();
