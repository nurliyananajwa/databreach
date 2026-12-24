import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import Icon from "@/components/app/hub/icons";
import type { RingTone } from "@/components/app/hub/ClockRing";
import { MonthsArea, StepColumns, Breakdown } from "./HomeCharts";
import Pending from "@/components/app/hub/Pending";
import { BREACH_STEPS, stepOf } from "@/lib/steps";
import { timeLeft } from "@/lib/incidents";
import type { Deadline } from "@/components/app/hub/ClockExplorer";
import { firstName } from "@/lib/names";
import type { HomeData } from "./page";
import "./lead.css";

// Home for the Compliance Officer. It answers, in this order: which breach
// needs me, how long is left, and what do I do next. The most urgent breach
// gets the main panel; the other open breaches are a short queue beside it;
// under them, the other things waiting for this person and a few figures.
// Each fact appears once: the breach in the main panel is not in the queue.

const H = 3.6e6;
const nf = new Intl.NumberFormat("en-MY");
const dayMon = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", timeZone: "Asia/Kuala_Lumpur" });
const mon = new Intl.DateTimeFormat("en-MY", { month: "short", timeZone: "Asia/Kuala_Lumpur" });
const KIND: Record<string, string> = { commissioner_72h: "Commissioner notice", subjects_7d: "Notice to the people affected", followup_30d: "Further information" };
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

// What the next step means, in a sentence.
const NEXT = [
  "Find out which data sets and how many people are involved, and link them to the incident.",
  "Answer the harm questions. The answers say who must be told.",
  "Record who must be told and why.",
  "Write and send the notices. A Commissioner notice goes to a Manager for approval first.",
];


// What the law asks, in the order it applies.
const DUTIES = [
  { type: "commissioner_72h", t: "Tell the Commissioner", s: "Within 72 hours of becoming aware" },
  { type: "subjects_7d", t: "Tell the people affected", s: "Within 7 days of the notice" },
  { type: "followup_30d", t: "Send further information", s: "Within 30 days of the notice" },
];
const SPAN: Record<string, number> = { commissioner_72h: 72 * H, subjects_7d: 7 * 24 * H, followup_30d: 30 * 24 * H };

// Dates: day, month and time; the year only when it isn't this year.
const dm = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });
const dmy = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });
const yr = (t: number) => new Date(t).toLocaleString("en-MY", { year: "numeric", timeZone: "Asia/Kuala_Lumpur" });
const at = (iso: string) => { const t = new Date(iso).getTime(); return yr(t) === yr(Date.now()) ? dm.format(t) : dmy.format(t); };
const day = (iso: string) => dayMon.format(new Date(iso));

type Inc = HomeData["incidents"][number];
/** The open deadline due first (provisional ones have not started). */
const runningDeadline = (ds: Deadline[]) => ds.filter((x) => x.status === "open" && !x.provisional).sort((a, b) => a.due_at.localeCompare(b.due_at))[0];
type Tone = RingTone;

export default function LeadHome({ me, d }: { me: CurrentUser; d: HomeData }) {
  const now = Date.now();
  const failed = new Set<string>((d as { failed?: string[] }).failed ?? []);
  const broke = (...k: string[]) => k.some((x) => failed.has(x));
  const open = d.incidents;

  const toneOf = (i: Inc): Tone => {
    const r = runningDeadline(i.deadlines);
    if (!r) return stepOf(i.status, i.noNotice, i.redo) >= 4 ? "done" : "idle";
    const ms = new Date(r.due_at).getTime() - now;
    return ms < 0 ? "late" : ms < 24 * H ? "warn" : "run";
  };
  const due = (i: Inc) => { const r = runningDeadline(i.deadlines); return r ? new Date(r.due_at).getTime() : Infinity; };
  const done = (i: Inc) => stepOf(i.status, i.noNotice, i.redo) >= 4;
  // Most pressing first; finished ones last.
  const ranked = [...open].sort((a, b) => Number(done(a)) - Number(done(b)) || due(a) - due(b) || b.reportedAt.localeCompare(a.reportedAt));

  // The main panel: the breach with the Commissioner deadline due first (the
  // legal hard limit); with none running, the most pressing unfinished one.
  const focusId = d.deadline?.incidents?.id ?? ranked[0]?.id ?? null;
  const focus = open.find((i) => i.id === focusId) ?? null;
  const queue = ranked.filter((i) => i.id !== focusId);

  // ---- the main panel's figures ----
  const run = focus ? (focus.deadlines.find((x) => x.type === "commissioner_72h" && x.status === "open" && !x.provisional) ?? runningDeadline(focus.deadlines)) : undefined;
  const tone: Tone = focus ? (run ? toneOf({ ...focus, deadlines: [run] }) : toneOf(focus)) : "idle";
  const step = focus ? stepOf(focus.status, focus.noNotice, focus.redo) : 0;
  const exposed = focus ? d.links.filter((l) => l.incident_id === focus.id).map((l) => d.dataSets.find((s) => s.id === l.data_set_id)).filter((s): s is HomeData["dataSets"][number] => !!s) : [];
  const ftasks = focus ? d.tasksBy[focus.code] : undefined;
  // the one big thing: time left (or past) on the deadline that runs first
  const runMs = run ? new Date(run.due_at).getTime() : null;
  const late = runMs != null && runMs < now;
  const big = run ? timeLeft(run.due_at, now).text : step >= 4 ? "All notices done" : "No clock running yet";
  const sentence = !focus ? "" : !run
    ? step >= 4 ? "Every notice this breach needs has been sent." : "The 72-hour clock starts once the date the business became aware is recorded."
    : run.type === "commissioner_72h"
      ? late ? `The Commissioner should have been told by ${at(run.due_at)}, 72 hours after becoming aware.` : `Tell the Commissioner by ${at(run.due_at)}, 72 hours after becoming aware${focus.awareAt ? ` on ${at(focus.awareAt)}` : ""}.`
      : run.type === "subjects_7d"
        ? late ? `The people affected should have been told by ${at(run.due_at)}.` : `Tell the people affected by ${at(run.due_at)}.`
        : late ? `Further information was due by ${at(run.due_at)}.` : `Send the Commissioner further information by ${at(run.due_at)}.`;
  // an ordinary progress bar: how much of this limit is used
  const startMs = run ? (run.type === "commissioner_72h" && focus?.awareAt ? new Date(focus.awareAt).getTime() : runMs! - SPAN[run.type]) : 0;
  const used = run ? Math.min(1, Math.max(0, (now - startMs) / (runMs! - startMs))) : 0;
  // each legal duty in a few words
  const dutyText = (type: string): { text: string; tone?: "late" | "warn" | "ok" } => {
    const x = focus?.deadlines.find((y) => y.type === type);
    if (!x) return { text: "Not set yet" };
    if (x.status === "not_required") return { text: "Not needed" };
    if (x.status === "met") return { text: `Done in time · ${day(x.met_at ?? x.due_at)}`, tone: "ok" };
    if (x.status === "missed") return { text: `Done late · ${day(x.met_at ?? x.due_at)}`, tone: "late" };
    if (x.provisional) return { text: "Not started" };
    const ms = new Date(x.due_at).getTime() - now;
    return ms < 0 ? { text: `Overdue since ${at(x.due_at)}`, tone: "late" } : { text: `Due ${at(x.due_at)}`, tone: ms < 24 * H ? "warn" : undefined };
  };

  // ---- what else waits for this person (not about a breach's step) ----
  // overdue tasks of the breach above are in its fact strip, so only the others here
  // counted from every open task (d.tasks keeps only five)
  const lateCount = Object.entries(d.tasksBy).reduce((t, [code, c]) => t + (code === focus?.code ? 0 : c.late), 0);
  const lateList = d.tasks.filter((t) => t.due_at && new Date(t.due_at).getTime() < now && t.incidents?.code !== focus?.code);
  type Item = { key: string; tone: "late" | "warn" | "plain"; title: string; sub: string; href: string; tag: string };
  const items: Item[] = [
    ...(lateCount ? [{ key: "tk", tone: "late" as const, title: lateCount === 1 ? "A task is overdue" : `${lateCount} tasks are overdue`, sub: lateList[0] ? `${lateList[0].title} · ${lateList[0].incidents?.code}${lateList[0].assignee ? ` · ${firstName(lateList[0].assignee)}` : ""}` : "See them on the Tasks page", href: "/tasks", tag: "Tasks" }] : []),
    ...(d.noOwner ? [{ key: "ow", tone: "plain" as const, title: `${plural(d.noOwner, "data set")} without an owner`, sub: "Every data set needs someone responsible for it", href: "/inventory", tag: "Inventory" }] : []),
  ];

  // ---- figures ----
  const byStep = [...BREACH_STEPS.map((s) => s.short), "Done"].map((label, k) => { const at = open.filter((i) => stepOf(i.status, i.noNotice, i.redo) === k); return { label, n: at.length, late: at.filter((i) => toneOf(i) === "late").length }; });
  const unassessed = open.filter((i) => i.status === "reported").length;
  const begun = d.byMonth.reduce((t, m) => t + m.n, 0);
  const noticeTotal = d.record.onTime + d.record.late + d.record.overdue;
  const records = d.dataSets.reduce((a, x) => a + (x.records ?? 0), 0);

  return (
    <main id="main" className="dash lh">
      {/* 1  The breach that needs you most: no boxes inside, just type, space and thin rules */}
      <section className={`dash-panel lh-focus obs-deadline ${tone}`} aria-labelledby="fx-h" data-tour="clock">
        {broke("incidents", "deadlines") ? <p className="lh-quiet">Couldn&apos;t load the open breaches. Refresh the page to try again.</p> : focus ? (
          <>
            <div className="lh-eyebrow">
              <span>Most urgent · <b>{focus.code}</b>{focus.reporter ? ` · reported by ${firstName(focus.reporter)}` : ""}</span>
              <Link href={`/incidents/${focus.id}`} className="lh-link">Open {focus.code}<Icon name="arrow" /><Pending /></Link>
            </div>
            <h1 className="lh-title" id="fx-h">{focus.title}</h1>
            <p className="lh-facts">
              <span>Data exposed: <b>{exposed.length ? `${exposed.map((x) => x.name).join(", ")} (${nf.format(exposed.reduce((t, x) => t + (x.records ?? 0), 0))} records)` : "not confirmed yet"}</b></span>
              <span>People affected: <b>{focus.people != null ? nf.format(focus.people) : "not known yet"}</b></span>
              <span>Tasks: <b>{ftasks ? `${ftasks.open} open` : "none"}</b>{ftasks?.late ? <em>{ftasks.late === 1 ? "one is overdue" : `${ftasks.late} are overdue`}</em> : null}</span>
            </p>

            <div className="lh-time">
              <b className={`lh-big ${tone}`}>{big}</b>
              <p>{sentence}</p>
              {run && (
                <div className={`lh-bar ${tone}`} role="img" aria-label={`${Math.round(used * 100)}% of the time limit used`}>
                  <span><i style={{ width: `${used * 100}%` }} /></span>
                  <small>{run.type === "commissioner_72h" ? `Aware ${at(new Date(startMs).toISOString())}` : `Started ${at(new Date(startMs).toISOString())}`}</small>
                  <small>Limit {at(run.due_at)}</small>
                </div>
              )}
            </div>

            <dl className="lh-duties" aria-label="What the law asks">
              {DUTIES.map((u) => { const v = dutyText(u.type); return (
                <div key={u.type}><dt>{u.t}</dt><dd className={v.tone}>{v.text}</dd><small>{u.s}</small></div>
              ); })}
            </dl>

            <div className="lh-next" data-tour="progress">
              {step < 4 ? <>
                <div><small>Next step · {step + 1} of 4 · {BREACH_STEPS[step].short}</small><p>{NEXT[step]}</p></div>
                <Link href={`/incidents/${focus.id}`} className="dash-cta">{BREACH_STEPS[step].label}<Icon name="chev" /><Pending /></Link>
              </> : <div><small>All four steps are done</small><p>Any follow-up is on the incident page.</p></div>}
            </div>
          </>
        ) : (
          <>
            <div className="lh-eyebrow">
              <span>All clear{begun ? ` · ${plural(begun, "breach", "breaches")} began in the last 6 months, none open now` : ""}</span>
              <Link href="/incidents?view=closed" className="lh-link">Closed incidents<Icon name="arrow" /><Pending /></Link>
            </div>
            <div className="lh-time calm">
              <h1 className="lh-big ok" id="fx-h">No open breach</h1>
              <p>Nothing needs you right now, {firstName(me.fullName)}. When a breach is reported, its time limits appear here.</p>
            </div>
            <dl className="lh-duties" aria-label="What the law asks when a breach is reported">
              {DUTIES.map((u) => <div key={u.type}><dt>{u.t}</dt><dd>{u.s}</dd></div>)}
            </dl>
            <div className="lh-next">
              <div><small>If something has gone wrong</small><p>Anyone can report a breach, even if they are not sure. Reporting early leaves the most of the 72 hours.</p></div>
              <Link href="/report" className="dash-cta">Report a breach<Icon name="chev" /><Pending /></Link>
            </div>
          </>
        )}
      </section>

      {/* 2  One side panel: the other breaches, then the rest of the to-do, as plain rows */}
      <section className="dash-panel lh-side" aria-label="Also waiting">
        <div className="lh-sh"><h2 id="q-h">Other open breaches</h2>{open.length > 0 && <Link href="/incidents" className="lh-link">See all {open.length}<Icon name="arrow" /><Pending /></Link>}</div>
        {queue.length ? (
          <ul className="lh-rows" aria-labelledby="q-h">
            {queue.slice(0, 2).map((i) => {
              const r = runningDeadline(i.deadlines); const t = toneOf(i); const k = stepOf(i.status, i.noNotice, i.redo);
              return (
                <li key={i.id} className={t}><Link href={`/incidents/${i.id}`} className="lh-q">
                  <code>{i.code}</code>
                  <span className="lh-left"><b>{r ? timeLeft(r.due_at, now).text : k < 4 ? "No clock yet" : "Done"}</b></span>
                  <span className="lh-t"><b>{i.title}</b><small>{k < 4 ? `Step ${k + 1} · ${BREACH_STEPS[k].label}` : "All steps done"}{r ? ` · ${KIND[r.type]}` : ""}</small></span>
                </Link></li>
              );
            })}
          </ul>
        ) : <p className="lh-quiet">{focus ? "None besides this one." : "None open."} When another breach is reported, it is listed here.</p>}

        <div className="lh-sh" data-tour="side"><h2 id="td-h">Also to do</h2></div>
        {broke("tasks", "sets") ? <p className="lh-quiet">Couldn&apos;t load this. Refresh to try again.</p> : items.length ? (
          <ul className="lh-rows" aria-labelledby="td-h">
            {items.map((n) => (
              <li key={n.key} className={n.tone}><Link href={n.href}>
                <span className="lh-t"><b>{n.title}</b><small>{n.sub}</small></span>
                <span className="lh-left"><small>{n.tag}</small></span>
              </Link></li>
            ))}
          </ul>
        ) : <p className="lh-quiet">Nothing else. No other task is late and every data set has an owner.</p>}

        <div className="lh-sh lh-data-h"><h2 id="pd-h">Personal data kept</h2></div>
        <Link href="/inventory" className="lh-data" data-tour="inventory" aria-labelledby="pd-h">
          {broke("sets", "fields") ? <span>Couldn&apos;t load</span> : (
            <span><b>{d.sets}</b> data sets · <b>{nf.format(records)}</b> records · <b>{d.fieldSensitive}</b> sensitive fields</span>
          )}
          <Icon name="arrow" />
        </Link>
      </section>

      {/* 3  One wide panel: three ordinary charts side by side, split by thin rules */}
      <section className="dash-panel lh-charts" aria-label="Figures">
        <div className="lh-chart">
          <h3>How many breaches began each month?</h3>
          <b className="lh-num">{begun}<small> in the last 6 months{d.byMonth.length ? ` · ${d.byMonth[d.byMonth.length - 1].n} this month` : ""}</small></b>
          {broke("months") ? <small className="lh-quiet">Couldn&apos;t load</small> : <MonthsArea months={d.byMonth.map((m) => m.n)} labels={d.byMonth.map((m) => mon.format(new Date(m.month)))} />}
        </div>
        <div className="lh-chart">
          <h3>Which step are open breaches at?</h3>
          <b className="lh-num">{open.length}<small> open{unassessed ? ` · ${plural(unassessed, "incident")} not assessed yet` : ""}</small></b>
          <div className="obs-bystep" aria-label="Open incidents by step"><StepColumns steps={byStep} /></div>
          {byStep.some((x) => x.late) && <small className="lh-key"><i />Has a time limit passed</small>}
        </div>
        <div className="lh-chart lh-notices">
          <h3>Were notices sent within 72 hours?</h3>
          {broke("notices72") ? <small className="lh-quiet">Couldn&apos;t load</small> : <>
            <b className="lh-num">{noticeTotal ? `${Math.floor((d.record.onTime / noticeTotal) * 100)}%` : "—"}<small>{noticeTotal ? ` on time · ${d.record.onTime} of ${noticeTotal} due so far` : " no notice due yet"}</small></b>
            <Breakdown parts={[{ key: "ok", label: "Sent on time", n: d.record.onTime }, { key: "late", label: "Sent late", n: d.record.late }, { key: "over", label: "Overdue now, not sent", n: d.record.overdue }]} />
            <Link href="/register" className="lh-link">Open the breach register<Icon name="arrow" /><Pending /></Link>
          </>}
        </div>
      </section>
    </main>
  );
}
