import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import Icon from "@/components/app/hub/icons";
import { Bars, Empty } from "@/components/app/hub/ui";
import DeadlineTimeline, { barsFor, Legend, rangeText, type Row } from "@/components/app/hub/DeadlineTimeline";
import { BREACH_STEPS, stepOf } from "@/lib/steps";
import { describeChange } from "@/lib/activity";
import Pending from "@/components/app/hub/Pending";
import type { HomeData } from "./page";
import { firstName } from "@/lib/names";
import { alertLabel, klDateTime, timeLeft } from "@/lib/incidents";
import type { Deadline } from "@/components/app/hub/ClockExplorer";
import "./home.css";

// Home: the deadline timeline first (how long is left on every open incident),
// then the hours of the most urgent clock, then three cards: the next steps,
// who has to act, and a greeting with the latest alerts.

const kl = new Intl.DateTimeFormat("en-MY", { weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const H = 3.6e6, DAY = 24 * H;

type Inc = HomeData["incidents"][number];
/** The open deadline that is due first (provisional ones have not started). */
const runningDeadline = (ds: Deadline[]) => ds.filter((d) => d.status === "open" && !d.provisional).sort((a, b) => a.due_at.localeCompare(b.due_at))[0];

export default function HomeView({ me, d, panel }: { me: CurrentUser; d: HomeData; panel?: string }) {
  const first = firstName(me.fullName);
  const open = d.incidents;
  const now = Date.now();
  const lead = me.role !== "staff";

  // Which cards could not load their data (see load() in page.tsx).
  const failed = new Set<string>((d as { failed?: string[] }).failed ?? []);
  const broke = (...keys: string[]) => keys.some((k) => failed.has(k));
  const Failed = () => <Empty icon="alert" title="Couldn't load this" body="Refresh the page to try again." />;

  // The most urgent running clock (the Commissioner's 72 hours).
  const focus = d.deadline?.incidents ?? null;
  const focusStep = focus ? stepOf(focus.status) : 0;
  const hoursLeft = d.deadline ? (new Date(d.deadline.due_at).getTime() - now) / H : null;
  const hoursUsed = hoursLeft === null ? 0 : Math.max(0, Math.min(72, 72 - hoursLeft));
  const overdueH = d.deadline ? Math.max(0, -hoursLeft!) : 0;

  // Incidents, most urgent first: by the open deadline that is due first.
  const due = (i: Inc) => { const r = runningDeadline(i.deadlines); return r ? new Date(r.due_at).getTime() : Infinity; };
  const ranked = [...open].sort((a, b) => due(a) - due(b));
  const todo = ranked.filter((i) => stepOf(i.status, i.noNotice) < 4);
  const unassessed = open.filter((i) => i.status === "reported").length;
  const lateTasks = d.tasks.filter((t) => t.due_at && new Date(t.due_at).getTime() < now).length;
  const who = (k: number) => (k < 3 ? "Compliance Officer" : "Compliance Officer, then the Manager approves");

  const greeting =
    me.role === "staff"
      ? { t: `Hello, ${first}`, p: "Something wrong with personal data? Report it straight away, even if you are not sure. The Compliance Officer takes it from there." }
      : focus
        ? me.role === "manager"
          ? d.approvals > 0
            ? { t: "A notice is waiting for your approval", p: `${focus.code}: the Compliance Officer has drafted it. It can't go out until you approve it.` }
            : { t: `${focus.code} is with the Compliance Officer`, p: focusStep < 4 ? `They are on step ${focusStep + 1} of 4: ${BREACH_STEPS[focusStep].label.toLowerCase()}. You'll be alerted when the Commissioner notice needs your approval.` : "Nothing is needed from you yet." }
          : { t: `Good to see you, ${first}`, p: `Next for ${focus.code}: ${BREACH_STEPS[Math.min(focusStep, 3)].label.toLowerCase()}. ${overdueH > 0 ? "Its Commissioner notice is overdue." : `The Commissioner notice is due in ${timeLeft(d.deadline!.due_at, now).text.replace(" left", "")}.`}` }
        : { t: `Hello, ${first}`, p: open.length ? `${open.length} open incident${open.length > 1 ? "s" : ""}, no deadline running right now.` : "No open incidents. A good time to keep your data inventory up to date." };
  const action =
    me.role === "staff" ? { href: "/report", label: "Report a breach" }
    : me.role === "manager" && d.approvals > 0 ? { href: "/approvals", label: "Review the notice" }
    : focus ? { href: `/incidents/${focus.id}`, label: `Open ${focus.code}` } : null;

  const feedTitle = me.role === "manager" ? "Activity log" : "Alerts";
  const feed = (max: number) => me.role === "manager"
    ? d.audit.length
      ? d.audit.slice(0, max).map((a) => <li key={a.id}><time>{kl.format(new Date(a.created_at))}</time><span><b>{a.actor}</b> {lower(describeChange(a.table_name, a.action))}{a.times > 1 ? ` (×${a.times})` : ""}</span></li>)
      : null
    : d.alerts.length
      ? d.alerts.slice(0, max).map((a) => <li key={a.id} className={a.level !== "info" ? "urgent" : undefined}><time>{kl.format(new Date(a.created_at))}</time><span><b>{alertLabel(a)}</b> {a.message}</span></li>)
      : null;

  if (panel === "feed") {
    return (
      <main id="main" className="hub-main home">
        <nav className="hub-tabs" aria-label="Home views">
          <Link className="hub-tab" href="/home" scroll={false}>Overview</Link>
          <Link className="hub-tab" href="/home?panel=feed" scroll={false} aria-current="page">{feedTitle}</Link>
        </nav>
        <section className="hub-card" aria-labelledby="feed-h">
          <div className="hub-ch"><div><h2 id="feed-h"><Icon name={me.role === "manager" ? "list" : "bell"} />{feedTitle}</h2>
            <p className="sub">{me.role === "manager" ? "Locked: entries can never be edited" : "Deadlines and reminders for you"}</p></div></div>
          {broke(me.role === "manager" ? "audit" : "alerts") ? <Failed /> : feed(20) ? <ul className="home-feed">{feed(20)}</ul>
            : <Empty icon="bell" title={me.role === "manager" ? "Quiet so far" : "No alerts"} body={me.role === "manager" ? "Every change anyone makes is listed here, and can never be edited." : "You'll be reminded 24 hours and 6 hours before a deadline."} />}
          {me.role === "manager" && d.audit.length > 0 && <Link href="/audit" className="hub-back">See the full audit log</Link>}
        </section>
      </main>
    );
  }

  // ---- the timeline: 9 days back, 12 ahead ----
  const start = now - 9 * DAY, days = 21;
  const shown = ranked.slice(0, 6);
  const rows: Row[] = shown.map((i) => {
    const k = stepOf(i.status, i.noNotice);
    const r = runningDeadline(i.deadlines);
    const late = r && timeLeft(r.due_at, now).overdue;
    const bars = i.deadlines.filter((dl) => !dl.provisional).flatMap((dl) => barsFor(dl, now)) // not-started ones are on the incident page;
    return {
      key: i.id, href: `/incidents/${i.id}`, bars,
      head: <><span className={`tl-n ${k >= 4 ? "done" : late ? "late" : "run"}`}>{k >= 4 ? <Icon name="check" /> : k + 1}</span>
        <span><b>{i.code}</b><small>{k < 4 ? `Step ${k + 1} of 4 · ${BREACH_STEPS[k].short}` : "Done · follow-up"}</small></span></>,
    };
  });
  const byStep = [...BREACH_STEPS.map((s) => s.short), "Done"].map((label, k) => ({ label, n: open.filter((i) => stepOf(i.status, i.noNotice) === k).length }));

  return (
    <main id="main" className="hub-main home">
      {lead ? (
        <section className="hub-card home-tl obs-deadline" aria-labelledby="tl-h" data-tour="clock">
          <div className="home-tl-head">
            <div>
              <h1 id="tl-h">Deadlines</h1>
              <p className="sub">{broke("deadlines") ? "Couldn't load the most urgent deadline" : d.deadline?.incidents
                ? <>Most urgent: <b>{d.deadline.incidents.code}</b> · Commissioner notice {overdueH > 0 ? "was due" : "due"} {klDateTime.format(new Date(d.deadline.due_at))}</>
                : "No 72-hour clock running"}</p>
            </div>
            <div className="obs-bystep" aria-label="Open incidents by step">
              {byStep.map((s, k) => <div key={s.label} className={s.n ? (k === 4 ? "on done" : "on") : undefined}><b>{s.n}</b><small>{s.label}</small></div>)}
            </div>
            <span className="hub-pill" aria-hidden="true"><Icon name="clock" />{rangeText(start, days)}</span>
            <Link className="hub-pill" href="/incidents"><Icon name="arrow" />See all {open.length} open incidents<Pending /></Link>
          </div>
          <Legend />
          {broke("incidents") ? <Failed /> : rows.length ? (
            <DeadlineTimeline rows={rows} start={start} days={days} now={now} />
          ) : (
            <div className="obs-noclock">
              <p className="obs-noclock-h"><b>No open incidents</b>When a breach is reported, its deadlines appear here as bars, counted from when the business became aware.</p>
              <ol>
                <li><b>72 hours</b><span>Notify the Commissioner</span></li>
                <li><b>7 days</b><span>Tell the people affected, if harm is likely</span></li>
                <li><b>30 days</b><span>Send any further information</span></li>
              </ol>
            </div>
          )}
        </section>
      ) : (
        <section className="hub-card home-hello" aria-labelledby="hello-h">
          <div className="orb" aria-hidden="true"><Icon name="shield" /></div>
          <div><h1 id="hello-h">{greeting.t}</h1><p>{greeting.p}</p></div>
          <Link href="/report" className="hub-pill blue big" data-tour="report"><Icon name="plus" />Report a breach<Pending /></Link>
        </section>
      )}

      {lead && d.deadline && (
        <section className="hub-card home-hours" aria-label="The 72-hour clock">
          <div className="home-hours-big">
            <small>{d.deadline.incidents?.code} · 72-hour clock</small>
            <b className={overdueH > 0 ? "hot" : hoursLeft! < 24 ? "warn" : undefined}>{overdueH > 0 ? timeLeft(d.deadline.due_at, now).text : `${Math.floor(hoursLeft!)} h left`}</b>
          </div>
          <div className="home-hours-dots">
            <Bars n={72} on={overdueH > 0 ? 72 : Math.floor(hoursUsed)} tone={overdueH > 0 ? "hot" : "on"} hotFrom={48} />
            <div className="hub-legend"><span>Found out {d.deadline.incidents ? klDateTime.format(new Date(d.deadline.incidents.aware_at)) : ""}</span><span>24 h and 6 h reminders</span><span>Due {klDateTime.format(new Date(d.deadline.due_at))}</span></div>
          </div>
          {overdueH > 0 && <p className="home-hours-advice">{lateAdvice(focus?.status, me.role)}</p>}
        </section>
      )}

      <div className={`home-cards${lead ? "" : " staff"}`}>
        {lead ? (
          <section className="hub-card" aria-labelledby="next-h" data-tour="progress">
            <div className="hub-ch"><div><h2 id="next-h">Next steps</h2></div><Link className="hub-open" href="/incidents" data-tip="All incidents"><Icon name="arrow" /><Pending /></Link></div>
            {broke("incidents") ? <Failed /> : todo.length ? (
              <ul className="home-next">
                {todo.slice(0, 3).map((i, n) => {
                  const k = stepOf(i.status, i.noNotice);
                  const r = runningDeadline(i.deadlines);
                  const left = r ? timeLeft(r.due_at, now) : null;
                  return (
                    <li key={i.id} className={n === 0 ? "hot" : undefined}>
                      <div className="top"><div><h3>{BREACH_STEPS[k].label}</h3><p>{i.code} · {i.title}</p></div>
                        {left && <span className={`hub-badge-pill ${left.overdue ? "hot" : "run"}`}>{left.text}</span>}</div>
                      <div className="row"><span className="chip"><Icon name="person" />{me.role === "dp_lead" && k < 4 ? "You · " : ""}{who(k)}</span><span className="chip">Step {k + 1} of 4</span>
                        {n === 0 && <Link href={`/incidents/${i.id}`} className="hub-pill solid">Open<Icon name="chev" /><Pending /></Link>}</div>
                    </li>
                  );
                })}
              </ul>
            ) : <Empty icon="check" title="Nothing to do" body="Every open incident has finished its four steps." href="/report" cta="Report a breach" />}
            {/* With only one or two steps, the rules fill the space under them. */}
            {todo.length < 3 && (
              <><p className="home-rules-h">The three time limits</p>
              <ol className="home-rules" aria-label="The three deadlines">
                <li><b>72 h</b><span>Notify the Commissioner, from when the business became aware</span></li>
                <li><b>7 days</b><span>Tell the people affected, if harm is likely</span></li>
                <li><b>30 days</b><span>Send any further information</span></li>
              </ol></>
            )}
          </section>
        ) : (
          <section className="hub-card" aria-labelledby="mine-h">
            <div className="hub-ch"><div><h2 id="mine-h">My reports</h2><p className="sub">What happened after you reported</p></div><Link className="hub-open" href="/my-reports" data-tip="View all"><Icon name="arrow" /><Pending /></Link></div>
            {broke("incidents") ? <Failed /> : open.length ? (
              <ul className="hub-myrep">
                {open.slice(0, 4).map((i) => {
                  const at = stepOf(i.status, i.noNotice);
                  return (
                    <li key={i.id}>
                      <p><span className="code">{i.code}</span> {i.title}</p>
                      <ol aria-label={at < 4 ? `Step ${at + 1} of 4: ${BREACH_STEPS[at].label}` : "All four steps done"}>{BREACH_STEPS.map((st, k) => <li key={st.short} className={k < at ? "done" : k === at ? "now" : undefined}>{st.short}</li>)}</ol>
                    </li>
                  );
                })}
              </ul>
            ) : <Empty icon="inbox" title="Nothing reported" body="Reports you make will show their progress here." />}
          </section>
        )}

        <section className="hub-card" aria-labelledby="who-h" data-tour={me.role === "dp_lead" ? "inventory" : "approve"}>
          <div className="hub-ch"><div><h2 id="who-h">{lead ? "Who acts" : "My tasks"}</h2></div><Link className="hub-open" href="/tasks" data-tip="Tasks"><Icon name="arrow" /><Pending /></Link></div>
          {lead ? (
            <div className="home-people">
              <Link href="/incidents" className="person">
                <span className="av co">CO</span><b>{me.role === "dp_lead" ? "You" : "Compliance Officer"}</b><small>{me.role === "dp_lead" ? "Compliance Officer" : "Handles every breach"}</small>
                <span className={`chip${unassessed ? " warn" : ""}`}>{todo.length ? `${todo.length} incident${todo.length === 1 ? "" : "s"} to move` : "Nothing to move"}</span>
                {me.role === "dp_lead" && unassessed > 0 && <span className="chip warn">{unassessed} incident{unassessed === 1 ? "" : "s"} not assessed yet</span>}
              </Link>
              <Link href="/approvals" className="person">
                <span className="av mg">MG</span><b>{me.role === "manager" ? "You" : "Manager"}</b><small>Approves the Commissioner notice</small>
                {me.role === "manager"
                  ? broke("approvals") ? <span className="chip">Couldn&apos;t load</span> : <span className={`chip${d.approvals ? " warn" : ""}`}>{d.approvals} to approve</span>
                  : <span className="chip">Approval needed to send</span>}
              </Link>
              <Link href="/tasks" className="person">
                <span className="av tk"><Icon name="check" /></span><b>Tasks</b><small>Follow-up work during a breach</small>
                {broke("tasks") ? <span className="chip">Couldn&apos;t load</span> : <span className={`chip${lateTasks ? " warn" : ""}`}>{lateTasks ? "A task is overdue" : `${d.tasks.length} open`}</span>}
              </Link>
              {me.role === "dp_lead" ? (
                <Link href="/inventory" className="person">
                  <span className="av inv"><Icon name="db" /></span><b>Data inventory</b>
                  {broke("sets", "fields") ? <small>Couldn&apos;t load this</small> : <>
                    <small>{d.sets} data set{d.sets === 1 ? "" : "s"} · Sensitive fields: {d.fieldSensitive} · All fields: {d.fieldTotal}</small>
                    <span className={`chip${d.noOwner ? " warn" : ""}`}>{d.noOwner} without an owner</span>
                  </>}
                </Link>
              ) : (
                <Link href="/users" className="person">
                  <span className="av inv"><Icon name="users" /></span><b>Team</b>
                  {broke("people", "invites") ? <small>Couldn&apos;t load this</small> : <>
                    <small>{d.people} active member{d.people === 1 ? "" : "s"}</small>
                    <span className={`chip${d.leads === 0 ? " warn" : ""}`}>{d.leads === 0 ? "No active Compliance Officer" : `${d.invites} invite${d.invites === 1 ? "" : "s"} pending`}</span>
                  </>}
                </Link>
              )}
            </div>
          ) : broke("tasks") ? <Failed /> : d.tasks.length ? (
            <ul className="home-tasks">
              {d.tasks.map((t) => {
                const late = t.due_at && new Date(t.due_at).getTime() < now;
                return <li key={t.id}><span><b>{t.title}</b><small>{t.incidents?.code}{t.due_at ? ` · due ${kl.format(new Date(t.due_at))}` : ""}</small></span><span className={`hub-status ${late ? "late" : "prog"}`}>{late ? "Overdue" : "Open"}</span></li>;
              })}
            </ul>
          ) : <Empty icon="check" title="No tasks" body="Nothing has been given to you. You're all clear." />}
          {!lead && lateTasks > 0 && <p className="hub-msg-err" style={{ marginTop: 12 }}>A task is overdue</p>}
        </section>

        <section className="hub-card home-orb" aria-labelledby="orb-h" data-tour="side">
          {lead && <>
            <div className="orb" aria-hidden="true"><Icon name="shield" /></div>
            <h2 id="orb-h">{greeting.t}</h2>
            <p>{greeting.p}</p>
            <div className="row">
              {action && <Link href={action.href} className={`hub-pill blue${me.role === "dp_lead" && (overdueH > 0 || (hoursLeft ?? 99) < 24) ? " coral" : ""}`}>{action.label}<Pending /></Link>}
              <Link href="/report" className="hub-pill" data-tour="report"><Icon name="plus" />Report a breach<Pending /></Link>
            </div>
          </>}
          {!lead && <h2 id="orb-h" className="orb-title">{feedTitle}</h2>}
          {broke(me.role === "manager" ? "audit" : "alerts") ? <Failed /> : feed(3) ? <ul className="home-feed">{feed(3)}</ul>
            : <p className="home-quiet">{me.role === "manager" ? "No changes yet. Every change anyone makes is logged and can never be edited." : "No alerts. You'll be reminded 24 hours and 6 hours before a deadline."}</p>}
          <Link href="/home?panel=feed" className="hub-back">See all {lower(feedTitle)}</Link>
        </section>
      </div>
    </main>
  );
}

// What to do once the 72-hour window has passed, by where the incident is.
function lateAdvice(status: string | undefined, role: string) {
  if (role === "manager") return "When the Compliance Officer sends the Commissioner notice, approve it straight away. Every hour of delay has to be explained.";
  if (status === "reported") return "Confirm what was exposed and run the assessment, then record the decision. Note the reason for the delay.";
  if (status === "assessing") return "Finish the assessment and record the decision, so the Commissioner notice can go out. Note the reason for the delay.";
  return "Send the Commissioner notice as soon as you can and record the reason for the delay.";
}
