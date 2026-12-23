// RO3 dashboard: with 500 incidents, compares every figure on the pages with a direct SQL count, and times the pages.
// The SQL reads the tables themselves, not the functions the pages use. Run after seed-500.cjs.
const { chromium } = require("playwright"), { execFileSync } = require("node:child_process"), fs = require("node:fs");
const BASE = "http://localhost:3100", DIR = "/tmp/pdpa-web", SHOTS = `${DIR}/shots`; fs.mkdirSync(SHOTS, { recursive: true });
const sql = (q) => execFileSync("psql", ["-h", `${DIR}/run`, "-p", "54332", "-U", "postgres", "-d", "pdpa", "-XqAt", "-c", q], { encoding: "utf8" }).trim();
const one = (q) => Number(sql(q)), num = (t) => Number((String(t).match(/-?[\d,]+/) ?? ["NaN"])[0].replace(/,/g, ""));
const out = [], check = (page, who, what, e, a) => { out.push({ page, who, figure: what, sql: e, screen: a, result: String(e) === String(a) ? "PASS" : "FAIL" }); };
const role = { dp_lead: "Compliance Officer", manager: "Manager" };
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

async function compare(p, r) {
  const who = role[r]; let headline;
  // Home
  await go(p, "/home"); const body = (await p.locator("main").innerText()).replace(/\s+/g, " ");
  await p.screenshot({ path: `${SHOTS}/dash-home-${r}.png`, fullPage: true });
  const all = body.match(/See all ([\d,]+) open incidents/); check("Home", who, "Open incidents", one(`select count(*) from ${I} where ${OPEN}`), all ? num(all[1]) : "not shown");
  // Steps, by the incident page's own rule: a decision made before the facts or the assessment changed no longer counts, so that incident goes back to Assess or Decide
  const old = "status not in ('reported','closed') and d_id is not null and not cur"; const step = { Confirm: v("count(*)", "status='reported'"), Assess: v("count(*)", `status='assessing' or ${old} and needs_reassessment`), Decide: v("count(*)", `${old} and not needs_reassessment and status<>'assessing'`), Notify: v("count(*)", "status='decided' and cur and nc"), Done: v("count(*)", "cur and (status in ('notified','follow_up') or status='decided' and not nc)") };
  for (const d of await p.locator(".obs-bystep > div").all()) { const l = await d.locator("small").innerText(); check("Home", who, `Open incidents at step ${l}`, step[l], num(await d.locator("b").innerText())); }
  const due = sql(`select i.code from public.deadlines d join ${I} on i.id=d.incident_id where d.type='commissioner_72h' and d.status='open' order by d.due_at limit 1`); check("Home", who, "Most urgent Commissioner deadline", due, ((await p.locator(".obs-deadline .sub").innerText()).match(/INC-\d+/) ?? ["not shown"])[0]);
  const late = one("select count(*) from public.tasks where completed_at is null and due_at<now()"); check("Home", who, "Says that a task is overdue", late > 0, r === "manager" ? /Overdue|A task is overdue/.test(body) : /A task is overdue|tasks are overdue/.test(body));
  if (r === "dp_lead") {
    check("Home", who, "Overdue tasks", late, [...body.matchAll(/([\d,]+) tasks are overdue|A task is overdue/g)].reduce((n, x) => n + (x[1] ? num(x[1]) : 1), 0)); // the main breach's strip and "Also for you" together
    const main = (await p.locator(".obs-deadline").innerText()).replace(/\s+/g, " "); check("Home", who, "Does not call an overdue breach finished", false, /was due|overdue/i.test(main) && /All (four )?steps (are )?done/i.test(main));
    headline = (await p.locator(".bp-head b").innerText()).trim();
    const rec = p.locator(".lh-fig", { hasText: "Commissioner notices" }), row = async (l) => num(await rec.locator(".lh-rows li", { hasText: l }).locator("b").innerText());
    check("Home", who, "Commissioner notices sent on time", v("count(*)", "csent<=aware_at+interval '72 hours'"), await row("Sent on time")); 
    const IN = "csent<=aware_at+interval '72 hours'", OVER = "status<>'closed' and csent is null and aware_at+interval '72 hours'<now() and (d_id is null or not cur or nc)", big = (await rec.locator(".lh-num").innerText()).replace(/\s+/g, " ");
    check("Home", who, "Commissioner notices on time (large figure)", sql(`${V} select floor(100.0*count(*) filter (where ${IN})/count(*) filter (where csent is not null or ${OVER}))||'% on time · '||count(*) filter (where ${IN})||' of '||count(*) filter (where csent is not null or ${OVER}) from v`), big);
    check("Home", who, "Hours to tell the Commissioner, one mark for each notice sent", v("count(*)", "csent is not null"), await rec.locator(".lh-took-plot > i").count()); check("Home", who, "Marks shown as late", v("count(*)", "csent>aware_at+interval '72 hours'"), await rec.locator(".lh-took-plot > i.late").count());
    check("Home", who, "Usual hours to tell the Commissioner (the middle value)", v("(select case when h>72 then ceil(h) else round(h) end from (select percentile_disc(0.5) within group (order by extract(epoch from csent-aware_at)/3600) h from v where csent is not null) x)", "true limit 1"), num((await rec.locator("figcaption").innerText()).match(/usually (\d+) h/)?.[1]));
    const top = (await p.locator(".lh-sets li").allInnerTexts()).map((x) => x.replace(/\s+/g, " ").trim()).join(" | "); check("Home", who, "Data sets listed: most sensitive fields first, then most records", sql("select string_agg(name||' '||approx_records||' records', ' | ' order by s desc, approx_records desc, code) from (select d.name, d.code, d.approx_records, (select count(*) from public.data_fields f where f.data_set_id=d.id and f.is_sensitive) s from public.data_sets d where d.status='active' order by 4 desc, 3 desc, 2 limit 3) t"), top);
    check("Home", who, "Commissioner notices sent late", v("count(*)", "csent>aware_at+interval '72 hours'"), await row("Sent late")); check("Home", who, "Commissioner notices overdue now", v("count(*)", OVER), await row("Overdue now"));
    const un = body.match(/(\d+) incidents? not assessed yet/); check("Home", who, "Incidents not assessed yet", one(`select count(*) from ${I} where i.status='reported'`), un ? num(un[1]) : "not shown");
    const inv = (await p.locator(".lh-fig[data-tour=inventory]").innerText()).replace(/\s+/g, " "); check("Home", who, "Active data sets", one("select count(*) from public.data_sets where status='active'"), num(inv.match(/([\d,]+) ?data sets/)[1]));
    check("Home", who, "Data sets without an owner", one("select count(*) from public.data_sets where status='active' and owner_id is null"), num((body.match(/([\d,]+) data sets? without an owner/) ?? [])[1]));
    check("Home", who, "Sensitive fields", one("select count(*) from public.data_fields where is_sensitive"), num(inv.match(/Sensitive fields: (\d+)/)[1])); check("Home", who, "All fields", one("select count(*) from public.data_fields"), num(inv.match(/Sensitive fields: \d+ of (\d+)/)[1]));
  } else {
    check("Home", who, "Notices to approve", one("select count(*) from public.notifications where status='pending_approval'"), num((body.match(/([\d,]+) ?to approve/) ?? [])[1])); check("Home", who, "Active members", one("select count(*) from public.profiles p where is_active and org_id=(select id from public.organisations where name like 'Teras%')"), num((body.match(/(\d+) active member/) ?? [])[1]));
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
  check("Register", who, "Told late", v("count(*)", "csent>aware_at+interval '72 hours'"), num(s["told late"])); check("Register", who, "People affected", v("sum(individuals_affected)"), num(s["people affected"]));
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
    check(name, who, "Told late", v("count(*)", `${w} and csent>aware_at+interval '72 hours'`), g(told, /([\d,]+) late/)); check(name, who, "Not told yet", v("count(*)", `${w} and cur and nc and csent is null`), (m.match(/([\d,]+) not (?:told )?yet|Not yet: ([\d,]+)/i) ?? []).slice(1).find(Boolean) ?? "not shown");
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

// Notices that sit right at a limit. The deadline rows of the temporary copy are set by hand for this, then put back.
async function limits(p) {
  const who = role.dp_lead, set = (rows) => sql(`set session_replication_role=replica; update public.deadlines d set status=coalesce(x.st,'not_required'), met_at=d.due_at-interval '72 hours'+x.took from (select d2.id, y.st, y.took from (select id, row_number() over (order by id) k from public.deadlines where type='commissioner_72h') d2 left join (values ${rows.map(([from, to, st, took]) => `(${from},${to},'${st}',interval '${took}')`).join(",")}) y(a,b,st,took) on d2.k between y.a and y.b) x where d.id=x.id`);
  const read = async () => { await go(p, "/home"); const t = p.locator(".lh-fig", { hasText: "Commissioner notices" }), c = async (l) => (await t.locator(l).innerText()).replace(/\s+/g, " ").trim(); return { big: await c(".lh-num"), took: (await c("figcaption")).split("· ")[1], late: await t.locator(".lh-took-plot > i.late").count() }; };
  sql("drop table if exists private.deadlines_before; create table private.deadlines_before as select id, status, met_at from public.deadlines where type='commissioner_72h'");
  try {
    set([[1, 299, "met", "40 hours"], [300, 300, "missed", "72 hours 20 minutes"]]); let h = await read(); check("Home", who, "299 of 300 notices on time is not called 100%", "99% on time · 299 of 300", h.big); check("Home", who, "299 of 300: one mark is late", 1, h.late);
    set([[1, 1, "missed", "72 hours 20 minutes"]]); h = await read(); check("Home", who, "One notice, sent at 72 h 20 min", "took 73 h", h.took); check("Home", who, "One late notice: on time", "0% on time · 0 of 1", h.big);
    set([[1, 1, "met", "71 hours 50 minutes"]]); h = await read(); check("Home", who, "One notice, sent at 71 h 50 min", "took 72 h", h.took); check("Home", who, "Sent at 71 h 50 min is not marked late", 0, h.late);
    set([[1, 1, "met", "71 hours 50 minutes"], [2, 2, "missed", "72 hours 20 minutes"]]); h = await read(); check("Home", who, "Two notices, one either side of the limit", "took 72 h and 73 h", h.took);
    set([[1, 1, "met", "20 hours"], [2, 3, "missed", "72 hours 20 minutes"]]); h = await read(); check("Home", who, "Three notices, the middle one at 72 h 20 min", "usually 73 h", h.took);
  } finally { sql("set session_replication_role=replica; update public.deadlines d set status=b.status, met_at=b.met_at from private.deadlines_before b where b.id=d.id; drop table private.deadlines_before"); }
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
  if (what !== "time") { const p = await Promise.all(["dp_lead", "manager"].map((r) => person(browser, r))); await compare(p[0], "dp_lead"); await compare(p[1], "manager"); await limits(p[0]); fs.writeFileSync(`${DIR}/${process.argv[3] ?? "out-figures"}.json`, JSON.stringify(out, null, 1)); console.log("figures", out.filter((x) => x.result === "PASS").length, "of", out.length); for (const x of out.filter((x) => x.result === "FAIL")) console.log("FAIL", x.page, "|", x.who, "|", x.figure, "| SQL", x.sql, "| screen", x.screen); }
  if (what !== "figures") { const rows = await time(browser); fs.writeFileSync(`${DIR}/out-times.json`, JSON.stringify(rows, null, 1)); console.table(rows); }
  await browser.close();
})();
