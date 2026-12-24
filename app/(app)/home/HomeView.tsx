import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import Icon from "@/components/app/hub/icons";
import ClockRing from "@/components/app/hub/ClockRing";
import Avatar from "@/components/app/Avatar";
import { BREACH_STEPS, stepOf } from "@/lib/steps";
import { describeChange } from "@/lib/activity";
import Pending from "@/components/app/hub/Pending";
import type { HomeData } from "./page";
import { firstName } from "@/lib/names";
import { alertLabel } from "@/lib/incidents";
import Dashboard from "./Dashboard";
import LeadHome from "./LeadHome";
import "./staff.css";

// Home. The Compliance Officer and the Manager get the dashboard; ?panel=feed
// is their full activity list. Staff get their own page: report a breach,
// what happens after, their reports and their tasks.

const kl = new Intl.DateTimeFormat("en-MY", { weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });
const day = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", timeZone: "Asia/Kuala_Lumpur" });
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const AFTER = [
  { a: "72 h", b: "The Commissioner is told", l: "If the breach is likely to cause harm" },
  { a: "7 days", b: "The people affected are told", l: "If significant harm is likely" },
  { a: "30 days", b: "Any further information", l: "Anything not known at first" },
];

export default function HomeView({ me, d, panel }: { me: CurrentUser; d: HomeData; panel?: string }) {
  const lead = me.role !== "staff";
  if (me.role === "dp_lead" && panel !== "feed") return <LeadHome me={me} d={d} />;
  if (lead && panel !== "feed") return <Dashboard me={me} d={d} />;
  const failed = new Set<string>((d as { failed?: string[] }).failed ?? []);
  const now = Date.now();
  if (lead) return <Feed me={me} d={d} failed={failed} />;

  const mine = d.incidents;
  const lateTasks = d.tasks.filter((t) => t.due_at && new Date(t.due_at).getTime() < now);
  return (
    <main id="main" className="dash sh">
      <section className="dash-panel sh-hero" aria-labelledby="sh-h">
        <p className="sh-eyebrow"><span className="lamp" />You can report any time</p>
        <h1 id="sh-h">Hello, {firstName(me.fullName)}</h1>
        <p className="sh-lead">Something wrong with personal data? Report it straight away, even if you are not sure. The AI assistant (beta) can help you write it, and the Compliance Officer takes it from there.</p>
        <Link href="/report" className="dash-cta sh-cta" data-tour="report"><Icon name="plus" />Report a breach<Pending /></Link>
        <ul className="sh-kinds" aria-label="For example">
          <li><span className="sh-ic a"><Icon name="mail" /></span><b>Sent to the wrong person</b><small>An email, letter or file with someone&apos;s details went to the wrong place</small></li>
          <li><span className="sh-ic b"><Icon name="lock" /></span><b>Lost or stolen</b><small>A laptop, phone, USB stick or paper file that holds personal data</small></li>
          <li><span className="sh-ic c"><Icon name="users" /></span><b>Seen by the wrong people</b><small>Left on a printer, shared by mistake, or opened without a reason</small></li>
        </ul>
      </section>

      <section className="dash-panel sh-after" aria-labelledby="af-h" data-tour="clock">
        <div className="dash-ph"><h2 id="af-h">After you report</h2></div>
        <div className="sh-clock">
          <ClockRing tone="idle" used={0} big="72 h" small="the legal limit" size={120} label="Breaches must reach the Commissioner within 72 hours" />
          <p className="sub">The 72 hours count from when the business found out, so a quick report gives the most time.</p>
        </div>
        <dl className="dash-dl">
          {AFTER.map((r) => <div key={r.a} className="rule"><dt><span>{r.a}</span>{r.b}</dt><dd><small>{r.l}</small></dd></div>)}
        </dl>
      </section>

      <section className="dash-panel sh-mine" aria-labelledby="mine-h" data-tour="progress">
        <div className="dash-ph"><div><h2 id="mine-h">My reports</h2><p>{mine.length ? `${mine.length} still open · only you see this list` : "Only you see this list"}</p></div>
          <Link href="/my-reports" className="dash-pill sm"><Icon name="arrow" />All my reports<Pending /></Link></div>
        {failed.has("incidents") ? <p className="sh-quiet">Couldn&apos;t load your reports. Refresh the page to try again.</p> : mine.length ? (
          <ul className="sh-reports">
            {mine.slice(0, 3).map((i) => {
              const k = stepOf(i.status, i.noNotice, i.redo);
              return (
                <li key={i.id} className={k >= 4 ? "done" : undefined}><Link href="/my-reports">
                  <span className="sh-code">{i.code}<small>{day.format(new Date(i.reportedAt))}</small></span>
                  <span className="sh-what"><b>{i.title}</b><small>{k < 4 ? `Step ${k + 1} of 4 · ${BREACH_STEPS[k].label}` : "All four steps done"}</small></span>
                  <ol className="dash-steps" aria-hidden="true">{BREACH_STEPS.map((s, n) => <li key={s.short} className={n < k ? "done" : n === k ? "now" : undefined}><i />{s.short}</li>)}</ol>
                </Link></li>
              );
            })}
          </ul>
        ) : <div className="sh-empty"><span className="dash-orb" aria-hidden="true"><Icon name="shield" /></span><b>Nothing reported yet</b><p>Reports you make show their progress here.</p></div>}
      </section>

      <section className="dash-panel sh-tasks" aria-labelledby="tk-h" data-tour="side">
        <div className="dash-ph"><div><h2 id="tk-h">My tasks</h2><p>{d.tasks.length ? `${d.tasks.length} given to you` : "Given to you by the Compliance Officer"}</p></div>
          <Link href="/tasks" className="dash-pill sm"><Icon name="arrow" />Tasks<Pending /></Link></div>
        {failed.has("tasks") ? <p className="sh-quiet">Couldn&apos;t load your tasks.</p> : d.tasks.length ? (
          <ul className="sh-tasklist">
            {d.tasks.map((t) => {
              const late = Boolean(t.due_at && new Date(t.due_at).getTime() < now);
              return <li key={t.id} className={late ? "late" : undefined}><Link href="/tasks"><b>{t.title}</b><small>{t.incidents?.code}{t.due_at ? ` · ${late ? "was due" : "due"} ${kl.format(new Date(t.due_at))}` : ""}</small></Link></li>;
            })}
          </ul>
        ) : <p className="sh-quiet">Nothing has been given to you.</p>}
        {lateTasks.length > 0 && <p className="sh-late">A task is overdue</p>}
      </section>
    </main>
  );
}

// The Compliance Officer's alerts, or the Manager's activity log, in full.
function Feed({ me, d, failed }: { me: CurrentUser; d: HomeData; failed: Set<string> }) {
  const manager = me.role === "manager";
  const title = manager ? "Activity log" : "Alerts";
  const broke = failed.has(manager ? "audit" : "alerts");
  return (
    <main id="main" className="dash sh-feedpage">
      <section className="dash-panel" aria-labelledby="feed-h">
        <div className="dash-ph"><div><h1 id="feed-h">{title}</h1><p>{manager ? "Locked: entries can never be edited" : "Deadlines and reminders for you"}</p></div>
          <div className="dash-pills"><Link href="/home" className="dash-pill sm"><Icon name="home" />Back to Home</Link>
            {manager && <Link href="/audit" className="dash-pill sm"><Icon name="list" />Full audit log</Link>}</div></div>
        {broke ? <p className="sh-quiet">Couldn&apos;t load this. Refresh the page to try again.</p> : (
          <ul className="dash-feedl sh-feed">
            {manager
              ? d.audit.slice(0, 20).map((a) => <li key={a.id}><Avatar name={a.actorName ?? undefined} /><span><b>{a.actor}</b> {lower(describeChange(a.table_name, a.action))}{a.times > 1 ? ` (×${a.times})` : ""}</span><time>{kl.format(new Date(a.created_at))}</time></li>)
              : d.alerts.slice(0, 20).map((a) => <li key={a.id} className={a.level !== "info" ? "urgent" : undefined}><i className="dot" /><span><b>{alertLabel(a)}</b> {a.message}</span><time>{kl.format(new Date(a.created_at))}</time></li>)}
          </ul>
        )}
        {!broke && (manager ? d.audit : d.alerts).length === 0 && <p className="sh-quiet">{manager ? "Quiet so far. Every change anyone makes is listed here." : "No alerts. You'll be reminded 24 hours and 6 hours before a deadline."}</p>}
      </section>
    </main>
  );
}
