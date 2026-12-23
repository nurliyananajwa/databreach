import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import Icon from "@/components/app/hub/icons";
import type { RingTone } from "@/components/app/hub/ClockRing";
import BreachPath from "./BreachPath";
import Pending from "@/components/app/hub/Pending";
import Avatar from "@/components/app/Avatar";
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
const KIND: Record<string, string> = { commissioner_72h: "Commissioner notice", subjects_7d: "Notice to the people affected", followup_30d: "Further information" };
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

// What the next step means, in a sentence.
const NEXT = [
  "Find out which data sets and how many people are involved, and link them to the incident.",
  "Answer the harm questions. The answers say who must be told.",
  "Record who must be told and why.",
  "Write and send the notices. A Commissioner notice goes to a Manager for approval first.",
];


// The path on a quiet day: what the law asks once a breach is reported.
const GUIDE = [
  { t: "Business becomes aware", s: "The clock starts", span: "" },
  { t: "Tell the Commissioner", s: "Within 72 hours", span: "72 h" },
  { t: "Tell the people affected", s: "Within 7 days of the notice", span: "7 days" },
  { t: "Further information", s: "Within 30 days of the notice", span: "30 days" },
];
const GX = [0, 30, 62, 100];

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

  // ---- what else waits for this person (not about a breach's step) ----
  // overdue tasks of the breach above are in its fact strip, so only the others here
  // counted from every open task (d.tasks keeps only five)
  const lateCount = Object.entries(d.tasksBy).reduce((t, [code, c]) => t + (code === focus?.code ? 0 : c.late), 0);
  const lateList = d.tasks.filter((t) => t.due_at && new Date(t.due_at).getTime() < now && t.incidents?.code !== focus?.code);
  type Item = { key: string; tone: "late" | "warn" | "plain"; title: string; sub: string; href: string; who?: string | null; tag: string };
  const items: Item[] = [
    ...(lateCount ? [{ key: "tk", tone: "late" as const, title: lateCount === 1 ? "A task is overdue" : `${lateCount} tasks are overdue`, sub: lateList[0] ? `${lateList[0].title} · ${lateList[0].incidents?.code}${lateList[0].assignee ? ` · ${firstName(lateList[0].assignee)}` : ""}` : "See them on the Tasks page", href: "/tasks", who: lateList[0]?.assignee, tag: "Tasks" }] : []),
    ...(d.noOwner ? [{ key: "ow", tone: "plain" as const, title: `${plural(d.noOwner, "data set")} without an owner`, sub: "Every data set needs someone responsible for it", href: "/inventory", tag: "Inventory" }] : []),
  ];

  // ---- figures ----
  const byStep = [...BREACH_STEPS.map((s) => s.short), "Done"].map((label, k) => ({ label, n: open.filter((i) => stepOf(i.status, i.noNotice, i.redo) === k).length }));
  const unassessed = open.filter((i) => i.status === "reported").length;
  const begun = d.byMonth.reduce((t, m) => t + m.n, 0);
  const noticeTotal = d.record.onTime + d.record.late + d.record.overdue;
  const topSets = [...d.dataSets].sort((a, b) => b.sensitive - a.sensitive || (b.records ?? 0) - (a.records ?? 0)).slice(0, 3);
  const records = d.dataSets.reduce((a, x) => a + (x.records ?? 0), 0);

  return (
    <main id="main" className="dash lh">
      {/* 1  The breach that needs you most */}
      <section className={`dash-panel lh-focus obs-deadline ${tone}`} aria-labelledby="fx-h" data-tour="clock">
        {broke("incidents", "deadlines") ? <p className="lh-quiet">Couldn&apos;t load the open breaches. Refresh the page to try again.</p> : focus ? (
          <>
            <div className="lh-eyebrow"><span>Most urgent{focus.reporter ? ` · reported by ${firstName(focus.reporter)}` : ""}</span>
              <Link href={`/incidents/${focus.id}`} className="dash-pill sm"><Icon name="arrow" />Open {focus.code}<Pending /></Link></div>
            <div className="lh-head">
              <h1 className="sub" id="fx-h"><b>{focus.code}</b><span>{focus.title}</span></h1>
              <p className="lh-facts">
                <span>Data exposed: <b>{exposed.length ? `${exposed.map((x) => x.name).join(", ")} (${nf.format(exposed.reduce((t, x) => t + (x.records ?? 0), 0))} records)` : "not confirmed yet"}</b></span>
                <span>People affected: <b>{focus.people != null ? nf.format(focus.people) : "not known yet"}</b></span>
                <span>Tasks: <b>{ftasks ? `${ftasks.open} open` : "none"}</b>{ftasks?.late ? <em>{ftasks.late === 1 ? "A task is overdue" : `${ftasks.late} tasks are overdue`}</em> : null}</span>
              </p>
            </div>
            <BreachPath awareAt={focus.awareAt} deadlines={focus.deadlines} now={now} />
            <div className="lh-next" data-tour="progress">
              <ol className="lh-steps" aria-label={`Step ${Math.min(step, 3) + 1} of 4`}>
                {BREACH_STEPS.map((s, k) => <li key={s.short} className={k < step ? "done" : k === step ? "now" : undefined} title={s.label}>{k < step ? "✓" : k + 1}</li>)}
              </ol>
              {step < 4 ? <>
                <div><small>Next step · {step + 1} of 4</small><p>{NEXT[step]}</p></div>
                <Link href={`/incidents/${focus.id}`} className="dash-cta">{BREACH_STEPS[step].label}<Icon name="chev" /><Pending /></Link>
              </> : <div><small>All four steps are done</small><p>Any follow-up is on the incident page.</p></div>}
            </div>
          </>
        ) : (
          <div className="lh-calm">
            <div className="lh-eyebrow"><span>All clear{begun ? ` · ${plural(begun, "breach", "breaches")} began in the last 6 months, none open now` : ""}</span>
              <Link href="/incidents?view=closed" className="dash-pill sm"><Icon name="arrow" />Closed incidents<Pending /></Link></div>
            <div className="lh-calm-h">
              <span className="dash-orb" aria-hidden="true"><Icon name="check" /></span>
              <div className="sub"><h1 id="fx-h">No open breach</h1>Nothing needs you right now, {firstName(me.fullName)}.</div>
            </div>
            <h3 className="lh-guide-h">What happens when a breach is reported</h3>
            <div className="bp guide" role="img" aria-label="What happens when a breach is reported: the Commissioner within 72 hours, then the people affected within 7 days and further information within 30 days of that notice">
              <div className="bp-track">
                {GUIDE.slice(1).map((g, k) => <span key={g.t} className={`bp-seg ${k === 0 ? "next" : "ahead"}`} style={{ left: `${GX[k]}%`, width: `${GX[k + 1] - GX[k]}%` }}><em>{g.span}</em></span>)}
                {GUIDE.map((g, k) => <i key={g.t} className={`bp-dot ${k === 0 ? "past" : "ahead"}`} style={{ left: `${GX[k]}%` }} />)}
              </div>
              <ol className="bp-labels">
                {GUIDE.map((g, k) => <li key={g.t} style={{ left: `${GX[k]}%` }} data-edge={k === 0 ? "start" : k === GUIDE.length - 1 ? "end" : undefined}><b>{g.t}</b><small>{g.s}</small></li>)}
              </ol>
            </div>
            <div className="lh-next">
              <div><small>If something has gone wrong</small><p>Anyone can report a breach, even if they are not sure. Reporting early leaves the most of the 72 hours.</p></div>
              <Link href="/report" className="dash-cta">Report a breach<Icon name="chev" /><Pending /></Link>
            </div>
          </div>
        )}
      </section>

      <div className="lh-side">
      {/* 2  The other open breaches */}
      <section className="dash-panel lh-queue" aria-labelledby="q-h">
        <div className="dash-ph"><div><h2 id="q-h">Other open breaches</h2><p>{queue.length ? "Most pressing first" : focus ? "None besides this one" : "None open"}</p></div></div>
        {queue.length ? (
          <ul className="lh-list">
            {queue.slice(0, 3).map((i) => {
              const r = runningDeadline(i.deadlines); const t = toneOf(i); const k = stepOf(i.status, i.noNotice, i.redo);
              return (
                <li key={i.id} className={t}><Link href={`/incidents/${i.id}`}>
                  <span className="lh-code">{i.code}</span>
                  <span className="lh-t"><b>{i.title}</b><small>{k < 4 ? `Step ${k + 1} · ${BREACH_STEPS[k].label}` : "All steps done"}</small></span>
                  <span className="lh-left"><b>{r ? timeLeft(r.due_at, now).text : k < 4 ? "No clock yet" : "Done"}</b><small>{r ? KIND[r.type] : "\u00a0"}</small></span>
                </Link></li>
              );
            })}
          </ul>
        ) : <p className="lh-quiet">When another breach is reported, it is listed here.</p>}
        {open.length > 0 && <Link href="/incidents" className="dash-pill sm lh-all"><Icon name="arrow" />See all {plural(open.length, "open incident")}<Pending /></Link>}
      </section>

      {/* 3  Everything else that waits for you */}
      <section className="dash-panel lh-also" aria-labelledby="al-h" data-tour="side">
        <div className="dash-ph"><div><h2 id="al-h">Also for you</h2></div></div>
        {broke("tasks", "sets") ? <p className="lh-quiet">Couldn&apos;t load this. Refresh to try again.</p> : items.length ? (
          <ul className="lh-items">
            {items.map((n) => (
              <li key={n.key} className={n.tone}><Link href={n.href}>
                {n.who ? <Avatar name={n.who} /> : <i />}<span><b>{n.title}</b><small>{n.sub}</small></span><em>{n.tag}</em><Pending />
              </Link></li>
            ))}
          </ul>
        ) : <p className="lh-quiet">Nothing else. No other task is late and every data set has an owner.</p>}
      </section>

      {/* the personal data the business keeps, filling the column */}
      <Link href="/inventory" className="dash-panel lh-fig lh-data" data-tour="inventory">
        <span className="lh-fig-h"><i><Icon name="db" /></i>Personal data kept<Icon name="arrow" /></span>
        <b className="lh-num">{d.sets}<small> data sets · {nf.format(records)} records</small></b>
        {broke("sets", "fields") ? <small className="lh-fig-s">Couldn&apos;t load</small> : <>
          <small className="lh-key"><i />Sensitive fields: {d.fieldSensitive} of {d.fieldTotal}, by data set</small>
          {/* each data set: its fields as cells, sensitive ones first */}
          <ul className="lh-sets">
            {topSets.map((x) => (
              <li key={x.id}>
                <span>{x.name}</span><b>{x.records != null ? `${nf.format(x.records)} records` : "—"}</b>
                <Cells parts={[["sens", x.sensitive], ["plain", Math.max(0, x.fields - x.sensitive)]]} />
              </li>
            ))}
          </ul>
          {d.dataSets.length > topSets.length && <small className="lh-fig-s">and {plural(d.dataSets.length - topSets.length, "more data set")}</small>}
        </>}
      </Link>
      </div>

      {/* 4  Figures: each tile is its own panel */}
      <div className="lh-figs" aria-label="Figures">
        <Link href="/incidents" className="dash-panel lh-fig">
          <span className="lh-fig-h"><i><Icon name="alert" /></i>Open incidents<Icon name="arrow" /></span>
          <b className="lh-num">{open.length}<small> {unassessed ? `· ${plural(unassessed, "incident")} not assessed yet` : "· all assessed"}</small></b>
          {/* one row per step; up to 24 a cell per incident, past that a scaled bar */}
          <div className="obs-bystep lh-ladder" aria-label="Open incidents by step">
            {byStep.map((s, k) => (
              <div key={s.label} className={`s${k}${s.n ? " on" : ""}`}>
                <small>{s.label}</small>
                <Meter n={s.n} of={open.length} />
                <b>{s.n}</b>
              </div>
            ))}
          </div>
        </Link>
        <Link href="/register" className="dash-panel lh-fig">
          <span className="lh-fig-h"><i><Icon name="book" /></i>Commissioner notices<Icon name="arrow" /></span>
          {broke("notices72") ? <small className="lh-fig-s">Couldn&apos;t load</small> : <>
            <b className="lh-num">{noticeTotal ? `${Math.floor((d.record.onTime / noticeTotal) * 100)}%` : "—"}<small> on time · {d.record.onTime} of {noticeTotal}</small></b>
            <Took hours={d.record.taken} />
            <ul className="lh-rows">
              <li><span><i className="ok" />Sent on time</span><b>{d.record.onTime}</b></li>
              <li><span><i className="late" />Sent late</span><b>{d.record.late}</b></li>
              <li><span><i className="over" />Overdue now, not sent</span><b className={d.record.overdue ? "late" : undefined}>{d.record.overdue}</b></li>
            </ul>
          </>}
        </Link>
      </div>
    </main>
  );
}

// Hours from becoming aware to telling the Commissioner: one fine mark per
// notice on a 0 to 96 hour scale with the 72-hour limit drawn in. Marks
// overlap as they pile up, so 90 notices read as a dense band, 2 as two lines.
// Whole hours that never cross the limit by rounding: a late notice rounds up
// (72 h 20 min is "73 h"), one on time never rounds past 72.
const hrs = (h: number) => (h > 72 ? Math.ceil(h) : Math.min(72, Math.round(h)));

function Took({ hours }: { hours: number[] }) {
  if (!hours.length) return <p className="lh-took-none">No notice sent yet. Each one sent is marked here by how many hours it took.</p>;
  const mid = [...hours].sort((a, b) => a - b)[Math.floor((hours.length - 1) / 2)];
  // "usually" only once there are enough notices for a middle value to mean something
  const sorted = [...hours].sort((a, b) => a - b).map(hrs);
  const said = sorted.length === 1 ? <>took <b>{sorted[0]} h</b></> : sorted.length === 2 ? <>took <b>{sorted[0]} h</b> and <b>{sorted[1]} h</b></> : <>usually <b>{hrs(mid)} h</b></>;
  const at = (h: number) => `${(Math.min(96, Math.max(0, h)) / 96) * 100}%`;
  return (
    <figure className="lh-took" aria-label={`Hours taken to tell the Commissioner, one mark per notice: ${sorted.length < 3 ? sorted.map((h) => `${h} hours`).join(" and ") : `usually ${hrs(mid)} hours`}`}>
      <span className="lh-took-plot" aria-hidden="true">
        <span className="lh-took-zone" style={{ left: at(72) }} />
        {hours.map((h, k) => <i key={k} className={h > 72 ? "late" : undefined} style={{ left: at(h) }} />)}
        <b className="lh-took-mid" style={{ left: at(mid) }} />
      </span>
      <span className="lh-took-axis" aria-hidden="true">{[0, 24, 48, 72, 96].map((h) => <small key={h} style={{ left: at(h) }}>{`${h} h`}</small>)}</span>
      <figcaption>Hours to tell the Commissioner · {said}</figcaption>
    </figure>
  );
}

// One cell per item, so a handful reads as a handful; past 40 the cells would
// blur, so it becomes one proportional bar.
function Cells({ parts }: { parts: [string, number][] }) {
  const total = parts.reduce((t, [, n]) => t + n, 0);
  if (total > 40) return <span className="lh-share" aria-hidden="true">{parts.map(([k, n]) => n > 0 && <i key={k} className={k} style={{ flexGrow: n }} />)}</span>;
  return <span className="lh-cells" aria-hidden="true">{parts.flatMap(([k, n]) => Array.from({ length: n }, (_, j) => <i key={`${k}${j}`} className={k} />))}</span>;
}

// A step's share of all open incidents: a cell per incident up to 24,
// otherwise a bar on a scale with a tick every tenth.
function Meter({ n, of }: { n: number; of: number }) {
  if (of <= 24) {
    const slots = Math.max(of, 1);
    return <span className="lh-meter cells" aria-hidden="true">{Array.from({ length: slots }, (_, j) => <i key={j} className={j < n ? "on" : undefined} />)}</span>;
  }
  return <span className="lh-meter bar" aria-hidden="true"><i style={{ width: `${(n / of) * 100}%` }} /></span>;
}
