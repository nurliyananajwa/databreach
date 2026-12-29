// Home for Staff, on the Compliance Officer's Home grid (najwa's picture, three
// equal columns): a plain title; the one strong block two columns wide (report
// a breach with the AI assistant's bar, and what counts as a breach) beside
// After you report; then My reports, My tasks and the "Also for you" slideshow.

import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import Icon, { PAGE_ICON } from "@/components/app/hub/icons";
import Pending from "@/components/app/hub/Pending";
import ClockRing from "@/components/app/hub/ClockRing";
import Insights, { type Slide } from "@/components/app/Insights";
import { BREACH_STEPS, stepOf } from "@/lib/steps";
import { firstName } from "@/lib/names";
import type { HomeData } from "./page";
import AskBar from "./AskBar";
import "./lead.css";
import "./staff.css";

const kl = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });
const day = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", timeZone: "Asia/Kuala_Lumpur" });
const AFTER = [
  { a: "72 h", b: "The Commissioner is told", l: "If the breach is likely to cause harm" },
  { a: "7 days", b: "The people affected are told", l: "If significant harm is likely" },
  { a: "30 days", b: "Any further information", l: "Anything not known at first" },
];
const KINDS = [
  { icon: "mail", b: "Sent to the wrong person", s: "An email, letter or file went to the wrong place" },
  { icon: "lock", b: "Lost or stolen", s: "A laptop, phone, USB stick or paper file" },
  { icon: "users", b: "Seen by the wrong people", s: "Left on a printer, shared by mistake" },
] as const;
// What helps the Compliance Officer most, in the box My tasks leaves free when
// nothing is given to you (your tasks then move into the slideshow).
const READY = [
  { a: "When", b: "When it happened, and when you noticed" },
  { a: "What", b: "Which personal data: names, IC numbers, bank details…" },
  { a: "Who", b: "Who may have seen it, and how many people it is about" },
  { a: "Done", b: "Anything already done, like asking for an email back" },
];
// rows that always fit the box at its smallest (the page is one screen high)
const SHOW = 2, SHOW_TASKS = 3;
// What is happening to a report at each step, in plain words.
const NOW = [
  "The Compliance Officer is checking what was exposed.",
  "The Compliance Officer is assessing the harm.",
  "The Compliance Officer is deciding who must be told.",
  "The Commissioner and, if needed, the people affected are being told.",
  "Done. Anyone else who must be told has been told.",
];

export default function StaffHome({ me, d }: { me: CurrentUser; d: HomeData }) {
  const failed = new Set<string>((d as { failed?: string[] }).failed ?? []);
  const now = Date.now();
  const mine = d.incidents;
  // counts from every open task (d.tasks keeps only the first five)
  const taskCount = Object.values(d.tasksBy).reduce((t, c) => t + c.open, 0);
  const lateCount = Object.values(d.tasksBy).reduce((t, c) => t + c.late, 0);
  const unread = d.unread ?? 0;

  const slides: Slide[] = [
    { key: "/notifications", href: "/notifications", label: "Notifications", icon: PAGE_ICON["/notifications"] ?? "bell", tint: "violet",
      big: unread ? `${unread} unread` : "All read", text: unread ? "News about your reports and the tasks given to you." : "News about your reports and your tasks arrives here and on the bell.", cta: "Open notifications" },
    { key: "early", href: "/report", label: "Report early", icon: "clock", tint: "blue",
      big: "72 h", text: "The time limit counts from when the business found out, so a quick report gives the most time.", cta: "Fill in the form" },
    { key: "unsure", href: "/report", label: "Not sure?", icon: "alert", tint: "blue",
      big: "Report it", text: "A report that turns out to be nothing is fine. A late one can break the 72-hour rule.", cta: "Report a breach" },
    { key: "/settings", href: "/settings", label: "Settings", icon: PAGE_ICON["/settings"] ?? "gear", tint: "slate",
      big: "Your profile", text: "Your details and how you sign in.", cta: "Open settings" },
  ];
  if (!unread) slides.push(slides.shift()!);
  // No tasks: the box below shows what to have ready instead, and tasks get a slide.
  const noTasks = !failed.has("tasks") && d.tasks.length === 0;
  if (noTasks) slides.push({ key: "/tasks", href: "/tasks", label: "My tasks", icon: PAGE_ICON["/tasks"] ?? "check", tint: "teal",
    big: "None", text: "When the Compliance Officer needs your help on a breach, the task shows here with its due date.", cta: "Open tasks" });

  return (
    <main id="main" className="dash lh fp sh2">
      {/* 1  What this is and who it is for: a plain page title, no box */}
      <header className="fp-title">
        <h1 id="sx-h">Hello, {firstName(me.fullName)}</h1>
        <p><b>Staff</b> · Report a personal data breach the moment you see it. You don&apos;t need to be sure: the Compliance Officer checks every report.</p>
      </header>

      {/* 2  What to do next: report, with the AI assistant's bar (two columns wide) */}
      <section className={`dash-panel fp-next sh2-next${lateCount ? " late" : ""}`} aria-labelledby="sn-h" data-tour="report">
        <div className="fp-head">
          <h2 id="sn-h">What to do next</h2>
          {lateCount > 0 && <Link href="/tasks" className="lh-link">{lateCount === 1 ? "1 task is overdue" : `${lateCount} tasks are overdue`}<Icon name="arrow" /><Pending /></Link>}
        </div>
        <div className="fp-what">
          <small>Something wrong with personal data?</small>
          <p>Tell us straight away, in your own words, in English or Malay.</p>
        </div>
        <AskBar />
        <ul className="sh2-kinds" aria-label="For example">
          {KINDS.map((k) => <li key={k.b}><i aria-hidden="true"><Icon name={k.icon} /></i><span><b>{k.b}</b><small>{k.s}</small></span></li>)}
        </ul>
      </section>

      {/* 3  The boxes */}
      <section className="fp-all" aria-labelledby="sa-h">
        <h2 id="sa-h">Everything you can do</h2>
        <section className="dash-panel fp-box fp-side sh2-after" aria-labelledby="af-h" data-tour="clock">
          <span className="fp-bh">
            <i aria-hidden="true" className="sky"><Icon name="clock" /></i>
            <span><b id="af-h">After you report</b><span>What the law asks of the business, and when.</span></span>
          </span>
          <div className="sh2-clock">
            <ClockRing tone="idle" used={0} big="72 h" small="the legal limit" size={112} label="Breaches must reach the Commissioner within 72 hours" />
          </div>
          <dl className="sh2-rules">
            {AFTER.map((r) => <div key={r.a}><dt><span>{r.a}</span>{r.b}</dt><dd>{r.l}</dd></div>)}
          </dl>
        </section>

        <Link href="/my-reports" className="dash-panel fp-box fp-b1" data-tour="progress">
          <span className="fp-bh">
            <i aria-hidden="true" className="indigo"><Icon name={PAGE_ICON["/my-reports"] ?? "inbox"} /></i>
            <span><b>My reports</b><span>Where each one is. Only you see this list.</span></span>
            {!failed.has("incidents") && <p className="fp-num"><b>{mine.length}</b>still open</p>}
          </span>
          {failed.has("incidents") ? <p className="lh-quiet">Couldn&apos;t load your reports. Refresh the page to try again.</p> : mine.length ? (
            <ul className="sh2-reports">
              {mine.slice(0, SHOW).map((i) => {
                const k = stepOf(i.status, i.noNotice, i.redo);
                return (
                  <li key={i.id} className={k >= 4 ? "done" : undefined}>
                    <span className="sh2-what"><span>{i.title}</span><small><b>{i.code}</b> · reported {day.format(new Date(i.reportedAt))}</small><small className="sh2-now">{k >= 4 && i.noNotice ? "Done. The assessment found no one must be told." : NOW[Math.min(k, 4)]}</small></span>
                    <ol className="sh2-track" aria-hidden="true">{BREACH_STEPS.map((st, n) => <li key={st.short} className={n < k ? "done" : n === k ? "now" : undefined}><i />{st.short}</li>)}</ol>
                  </li>
                );
              })}
              {mine.length > SHOW && <li className="sh2-more">and {mine.length - SHOW} more</li>}
            </ul>
          ) : <p className="fp-none">Nothing reported yet. Reports you make show their progress here.</p>}
          <Pending />
        </Link>

        {noTasks ? (
          <section className="dash-panel fp-box fp-b2 sh2-ready" aria-labelledby="rd-h">
            <span className="fp-bh">
              <i aria-hidden="true" className="teal"><Icon name="check" /></i>
              <span><b id="rd-h">Good to have ready</b><span>What the Compliance Officer asks first. Leave out what you don&apos;t know.</span></span>
            </span>
            <dl className="sh2-rules sh2-readylist">
              {READY.map((r) => <div key={r.a}><dt><span>{r.a}</span>{r.b}</dt></div>)}
            </dl>
            <Link href="/report" className="sh2-ready-go">Report a breach<Icon name="chev" /></Link>
          </section>
        ) : (
          <Link href="/tasks" className="dash-panel fp-box fp-b2 sh2-tasks" data-tour="side">
            <span className="fp-bh">
              <i aria-hidden="true" className="teal"><Icon name={PAGE_ICON["/tasks"] ?? "check"} /></i>
              <span><b>My tasks</b><span>Given to you by the Compliance Officer.</span></span>
              {!failed.has("tasks") && <p className="fp-num"><b>{taskCount}</b>open{lateCount ? <em>{lateCount} overdue</em> : null}</p>}
            </span>
            {failed.has("tasks") ? <p className="lh-quiet">Couldn&apos;t load your tasks.</p> : d.tasks.length ? (
              <ul className="sh2-tasklist">
                {d.tasks.slice(0, SHOW_TASKS).map((t) => {
                  const isLate = Boolean(t.due_at && new Date(t.due_at).getTime() < now);
                  return <li key={t.id} className={isLate ? "late" : undefined}><span>{t.title}</span><small><b>{t.incidents?.code}</b>{t.due_at ? <> · <em>{isLate ? "was due" : "due"} {kl.format(new Date(t.due_at))}</em></> : ""}</small></li>;
                })}
                {taskCount > SHOW_TASKS && <li className="sh2-more">and {taskCount - SHOW_TASKS} more</li>}
              </ul>
            ) : <p className="fp-none">Nothing has been given to you.</p>}
            <Pending />
          </Link>
        )}
        <div className="fp-ins"><Insights slides={slides} title="Also for you" /></div>
      </section>
    </main>
  );
}
