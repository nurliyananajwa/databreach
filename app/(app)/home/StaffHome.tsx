import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import Icon from "@/components/app/hub/icons";
import Pending from "@/components/app/hub/Pending";
import { BREACH_STEPS, staffNow, stepOf } from "@/lib/steps";
import { firstName } from "@/lib/names";
import { greeting } from "@/lib/greeting";
import type { HomeData } from "./page";
import AskBar from "./AskBar";
import "@/components/app/hub/dial.css";
import "./lead.css";
import "./staff.css";

// Home for Staff, in the same shape as the Compliance Officer's: the big strip
// asks what happened, with the AI assistant's box where the others have their
// next step (the assistant is for Staff only). No countdown here: the time limits
// are the Compliance Officer's job, and a clock could put someone off reporting.
// Under it: my reports, beside my tasks (or what to have ready when there are
// none) and what the law asks after a report.

const kl = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });
const day = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", timeZone: "Asia/Kuala_Lumpur" });
const AFTER = [
  { a: "72 h", b: "The Commissioner is told", l: "If the breach is likely to cause harm" },
  { a: "7 days", b: "The people affected are told", l: "If significant harm is likely" },
  { a: "30 days", b: "Any further information", l: "Anything not known at first" },
];
// What helps the Compliance Officer most, where My tasks would be when nothing
// is given to you.
const READY = [
  { a: "When", b: "When it happened, and when you noticed" },
  { a: "What", b: "Which personal data: names, IC numbers, bank details…" },
  { a: "Who", b: "Who may have seen it, and how many people it is about" },
  { a: "Done", b: "Anything already done, like asking for an email back" },
];
const SHOW = 4, SHOW_TASKS = 3;

export default function StaffHome({ me, d }: { me: CurrentUser; d: HomeData }) {
  const failed = new Set<string>((d as { failed?: string[] }).failed ?? []);
  const now = Date.now();
  const mine = d.incidents;
  // counts from every open task (d.tasks keeps only the first five)
  const taskCount = Object.values(d.tasksBy).reduce((t, c) => t + c.open, 0);
  const lateCount = Object.values(d.tasksBy).reduce((t, c) => t + c.late, 0);
  const noTasks = !failed.has("tasks") && d.tasks.length === 0;

  return (
    <main id="main" className="dash lh fp sh2">
      <header className="pg-top fp-title">
        <h1 id="sx-h">{greeting(now)}, {firstName(me.fullName)}</h1>
        {lateCount > 0
          ? <p><Link href="/tasks" className="lh-link late">{lateCount === 1 ? "1 task is overdue" : `${lateCount} tasks are overdue`}<Icon name="chev" /><Pending /></Link></p>
          : <p>You don&apos;t need to be sure to report. The Compliance Officer checks every report.</p>}
      </header>

      {/* 1  Tell us what happened: the AI assistant's box, or the plain form */}
      <section className="hero fp-next sh2-next run" aria-labelledby="sn-h" data-tour="report">
        <div className="hue" aria-hidden="true" />
        <div className="tx">
          <p className="fp-k">Something wrong with personal data?</p>
          <h2 id="sn-h" className="hero-t">What happened?</h2>
          <p className="fp-due">Say it in your own words, in English or Malay. An email to the wrong person, a lost laptop, a list left on the printer: it all counts.</p>
          <AskBar />
        </div>
        <div className="dial idle sh2-orb" aria-hidden="true"><Icon name="sparkle" /></div>
      </section>

      <div className="fp-two">
        <section className="dash-panel fp-list sh2-mine" aria-labelledby="mr-h" data-tour="progress">
          <h2 id="mr-h">My reports{!failed.has("incidents") && <small className="fp-num">{mine.length} still open</small>}</h2>
          {failed.has("incidents") ? <p className="fp-none">Couldn&apos;t load your reports. Refresh the page to try again.</p> : mine.length ? (
            <ul className="sh2-reports">
              {mine.slice(0, SHOW).map((i) => {
                const k = stepOf(i.status, i.noNotice, i.redo);
                return (
                  <li key={i.id}>
                    <span className="sh2-what"><span>{i.title}</span><small>{i.code} · reported {day.format(new Date(i.reportedAt))}</small><small className="sh2-now">{staffNow(k, false, i.noNotice)}</small></span>
                    <ol className="steps sh2-track" aria-hidden="true">{BREACH_STEPS.map((st, n) => <li key={st.short} className={n < k ? "done" : n === k ? "now" : undefined}>{st.short}</li>)}</ol>
                  </li>
                );
              })}
            </ul>
          ) : <p className="fp-none">Nothing reported yet. Reports you make show their progress here.</p>}
          {mine.length > 0 && <Link href="/my-reports" className="lh-link fp-more">{mine.length > SHOW ? `and ${mine.length - SHOW} more` : "Open My reports"}<Icon name="chev" /><Pending /></Link>}
        </section>

        <div className="fp-side">
          {noTasks ? (
            <section className="dash-panel fp-box sh2-ready" aria-labelledby="rd-h">
              <h2 id="rd-h">Good to have ready</h2>
              <p className="lh-quiet">What the Compliance Officer asks first. Leave out what you don&apos;t know.</p>
              <dl className="sh2-rules">{READY.map((r) => <div key={r.a}><dt>{r.a}</dt><dd>{r.b}</dd></div>)}</dl>
            </section>
          ) : (
            <Link href="/tasks" className="dash-panel fp-box sh2-tasks" data-tour="side">
              <h2>My tasks{!failed.has("tasks") && <small className="fp-num">{taskCount} open{lateCount ? <em>, {lateCount} overdue</em> : null}</small>}</h2>
              {failed.has("tasks") ? <p className="lh-quiet">Couldn&apos;t load your tasks.</p> : (
                <ul className="sh2-tasklist">
                  {d.tasks.slice(0, SHOW_TASKS).map((t) => {
                    const isLate = Boolean(t.due_at && new Date(t.due_at).getTime() < now);
                    return <li key={t.id} className={isLate ? "late" : undefined}><span>{t.title}</span><small>{t.incidents?.code}{t.due_at ? <> · <em>{isLate ? "was due" : "due"} {kl.format(new Date(t.due_at))}</em></> : ""}</small></li>;
                  })}
                  {taskCount > SHOW_TASKS && <li className="sh2-more">and {taskCount - SHOW_TASKS} more</li>}
                </ul>
              )}
              <Pending />
            </Link>
          )}
          <section className="dash-panel fp-box sh2-after" aria-labelledby="af-h" data-tour="clock">
            <h2 id="af-h">After you report</h2>
            <dl className="sh2-rules">{AFTER.map((r) => <div key={r.a}><dt>{r.a}</dt><dd>{r.b}<small>{r.l}</small></dd></div>)}</dl>
          </section>
        </div>
      </div>
    </main>
  );
}
