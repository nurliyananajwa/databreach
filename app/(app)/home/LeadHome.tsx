import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import Icon from "@/components/app/hub/icons";
import ClockRing, { type RingTone } from "@/components/app/hub/ClockRing";
import { deadlineRows } from "@/components/app/hub/ClockPanel";
import Pending from "@/components/app/hub/Pending";
import Avatar from "@/components/app/Avatar";
import { BREACH_STEPS, stepOf } from "@/lib/steps";
import { klDateTime, timeLeft } from "@/lib/incidents";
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
const mon = new Intl.DateTimeFormat("en-MY", { month: "short", timeZone: "UTC" });
const KIND: Record<string, string> = { commissioner_72h: "Commissioner notice", subjects_7d: "Notice to the people affected", followup_30d: "Further information" };
const SPAN: Record<string, number> = { commissioner_72h: 72, subjects_7d: 168, followup_30d: 720 };
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

// What the next step means, in a sentence.
const NEXT = [
  "Find out which data sets and how many people are involved, and link them to the incident.",
  "Answer the harm questions. The answers say who must be told.",
  "Record who must be told and why.",
  "Write and send the notices. A Commissioner notice goes to a Manager for approval first.",
];

const LIMITS = [
  { a: "72 h", b: "Tell the Commissioner", c: "From when the business became aware" },
  { a: "7 days", b: "Tell the people affected", c: "If they are likely to come to harm" },
  { a: "30 days", b: "Send further information", c: "Anything not known at first" },
];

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
    if (!r) return stepOf(i.status, i.noNotice) >= 4 ? "done" : "idle";
    const ms = new Date(r.due_at).getTime() - now;
    return ms < 0 ? "late" : ms < 24 * H ? "warn" : "run";
  };
  const due = (i: Inc) => { const r = runningDeadline(i.deadlines); return r ? new Date(r.due_at).getTime() : Infinity; };
  const done = (i: Inc) => stepOf(i.status, i.noNotice) >= 4;
  // Most pressing first; finished ones last.
  const ranked = [...open].sort((a, b) => Number(done(a)) - Number(done(b)) || due(a) - due(b) || b.reportedAt.localeCompare(a.reportedAt));

  // The main panel: the breach with the Commissioner deadline due first (the
  // legal hard limit); with none running, the most pressing unfinished one.
  const focusId = d.deadline?.incidents?.id ?? ranked.find((i) => !done(i))?.id ?? null;
  const focus = open.find((i) => i.id === focusId) ?? null;
  const queue = ranked.filter((i) => i.id !== focusId);

  // ---- the main panel's figures ----
  const run = focus ? (focus.deadlines.find((x) => x.type === "commissioner_72h" && x.status === "open" && !x.provisional) ?? runningDeadline(focus.deadlines)) : undefined;
  const tone: Tone = focus ? (run ? toneOf({ ...focus, deadlines: [run] }) : toneOf(focus)) : "idle";
  const left = run ? timeLeft(run.due_at, now) : null;
  const hoursLeft = run ? (new Date(run.due_at).getTime() - now) / H : 0;
  const span = run ? SPAN[run.type] : 72;
  const ring = !run ? { big: "—", small: "no clock yet" }
    : left!.overdue ? { big: left!.text.replace(/ overdue$/, ""), small: "overdue" }
    : { big: hoursLeft >= 96 ? `${Math.floor(hoursLeft / 24)} days` : hoursLeft >= 1 ? `${Math.floor(hoursLeft)} h` : "< 1 h", small: `left of ${span === 72 ? "72 h" : span === 168 ? "7 days" : "30 days"}` };
  const step = focus ? stepOf(focus.status, focus.noNotice) : 0;
  const exposed = focus ? d.links.filter((l) => l.incident_id === focus.id).map((l) => d.dataSets.find((s) => s.id === l.data_set_id)).filter((s): s is HomeData["dataSets"][number] => !!s) : [];
  const ftasks = focus ? d.tasksBy[focus.code] : undefined;

  // ---- what else waits for this person (not about a breach's step) ----
  // overdue tasks of the breach above are in its fact strip, so only the others here
  const lateList = d.tasks.filter((t) => t.due_at && new Date(t.due_at).getTime() < now && t.incidents?.code !== focus?.code);
  type Item = { key: string; tone: "late" | "warn" | "plain"; title: string; sub: string; href: string; who?: string | null; tag: string };
  const items: Item[] = [
    ...(lateList.length ? [{ key: "tk", tone: "late" as const, title: lateList.length === 1 ? "A task is overdue" : `${lateList.length} tasks are overdue`, sub: `${lateList[0].title} · ${lateList[0].incidents?.code}${lateList[0].assignee ? ` · ${firstName(lateList[0].assignee)}` : ""}`, href: "/tasks", who: lateList[0].assignee, tag: "Tasks" }] : []),
    ...(d.noOwner ? [{ key: "ow", tone: "plain" as const, title: `${plural(d.noOwner, "data set")} without an owner`, sub: "Every data set needs someone responsible for it", href: "/inventory", tag: "Inventory" }] : []),
  ];

  // ---- figures ----
  const byStep = [...BREACH_STEPS.map((s) => s.short), "Done"].map((label, k) => ({ label, n: open.filter((i) => stepOf(i.status, i.noNotice) === k).length }));
  const stepMax = Math.max(1, ...byStep.map((s) => s.n));
  const unassessed = open.filter((i) => i.status === "reported").length;
  const monthMax = Math.max(1, ...d.byMonth.map((m) => m.n));
  const monthTotal = d.byMonth.reduce((a, m) => a + m.n, 0);
  const records = d.dataSets.reduce((a, x) => a + (x.records ?? 0), 0);

  return (
    <main id="main" className="dash lh">
      {/* 1  The breach that needs you most */}
      <section className={`dash-panel lh-focus obs-deadline ${tone}`} aria-labelledby="fx-h" data-tour="clock">
        {broke("incidents", "deadlines") ? <p className="lh-quiet">Couldn&apos;t load the open breaches. Refresh the page to try again.</p> : focus ? (
          <>
            <div className="lh-eyebrow"><span>Most urgent</span>
              <Link href={`/incidents/${focus.id}`} className="dash-pill sm"><Icon name="arrow" />Open {focus.code}<Pending /></Link></div>
            <div className="lh-main">
              <ClockRing tone={tone} used={run ? Math.max(0, Math.min(72, 72 * (1 - hoursLeft / span))) : 0} big={ring.big} small={ring.small} size={184}
                label={run ? `${KIND[run.type]}: ${left!.text}` : "No deadline running yet"} />
              <div className="lh-what">
                <p className="sub"><b>{focus.code}</b><span>{focus.title}</span></p>
                <p className="lh-when">
                  {run ? <><strong className={tone}>{KIND[run.type]} {left!.overdue ? "was due" : "due"} {klDateTime.format(new Date(run.due_at))}</strong></> : <strong>No deadline running yet</strong>}
                  <span>{[focus.awareAt && `Aware since ${klDateTime.format(new Date(focus.awareAt))}`, focus.reporter && `reported by ${firstName(focus.reporter)}`].filter(Boolean).join(" · ")}</span>
                </p>
                <ol className="lh-steps" aria-label={`Step ${Math.min(step, 3) + 1} of 4`} data-tour="progress">
                  {BREACH_STEPS.map((s, k) => <li key={s.short} className={k < step ? "done" : k === step ? "now" : undefined}><i>{k < step ? <Icon name="check" /> : k + 1}</i>{s.short}</li>)}
                </ol>
                {step < 4 ? (
                  <div className="lh-next">
                    <div><small>Next step · {step + 1} of 4</small><p>{NEXT[step]}</p></div>
                    <Link href={`/incidents/${focus.id}`} className="dash-cta">{BREACH_STEPS[step].label}<Icon name="chev" /><Pending /></Link>
                  </div>
                ) : (
                  <div className="lh-next"><div><small>Next step</small><b>All four steps are done</b><p>Any follow-up is on the incident page.</p></div></div>
                )}
              </div>
            </div>
            <dl className="lh-facts">
              <div><dt>Data exposed</dt><dd>{exposed.length ? <><b>{exposed.map((s) => s.name).join(", ")}</b><small>{nf.format(exposed.reduce((a, s) => a + (s.records ?? 0), 0))} records · {exposed.reduce((a, s) => a + s.sensitive, 0)} sensitive fields</small></> : <><b>Not confirmed yet</b><small>No data set linked</small></>}</dd></div>
              <div><dt>People affected</dt><dd><b>{focus.people != null ? nf.format(focus.people) : "Not known yet"}</b><small>{focus.people != null ? "From the assessment" : "Counted in Confirm"}</small></dd></div>
              {deadlineRows(focus.deadlines, now).filter((r) => r.key !== run?.type).map((r) => (
                <div key={r.key}><dt>{r.key === "subjects_7d" ? "People affected told" : r.key === "followup_30d" ? "Further information" : "Commissioner told"}</dt><dd><b className={r.tone || undefined}>{r.state}</b><small>{r.state === "Not started" ? "After the Commissioner is told" : r.line || "\u00a0"}</small></dd></div>
              ))}
              <div><dt>Tasks</dt><dd><b>{ftasks ? `${ftasks.open} open` : "None"}</b><small className={ftasks?.late ? "late" : undefined}>{ftasks?.late ? (ftasks.late === 1 ? "A task is overdue" : `${ftasks.late} tasks are overdue`) : "\u00a0"}</small></dd></div>
            </dl>
          </>
        ) : (
          <div className="lh-calm">
            <span className="dash-orb" aria-hidden="true"><Icon name="check" /></span>
            <div><p className="sub"><b>No open breach</b>Nothing needs you right now, {firstName(me.fullName)}.</p>
              <p>When a breach is reported, it appears here with its 72-hour clock and the next step.</p></div>
          </div>
        )}
      </section>

      <div className="lh-side">
      {/* 2  The other open breaches */}
      <section className="dash-panel lh-queue" aria-labelledby="q-h">
        <div className="dash-ph"><div><h2 id="q-h">Other open breaches</h2><p>{queue.length ? "Most pressing first" : "None besides this one"}</p></div></div>
        {queue.length ? (
          <ul className="lh-list">
            {queue.slice(0, 5).map((i) => {
              const r = runningDeadline(i.deadlines); const t = toneOf(i); const k = stepOf(i.status, i.noNotice);
              return (
                <li key={i.id} className={t}><Link href={`/incidents/${i.id}`}>
                  <span className="lh-code">{i.code}</span>
                  <span className="lh-t"><b>{i.title}</b><small>{k < 4 ? `Step ${k + 1} · ${BREACH_STEPS[k].label}` : "All steps done"}</small></span>
                  <span className="lh-left"><b>{r ? timeLeft(r.due_at, now).text : k < 4 ? "No clock yet" : "Done"}</b><small>{r ? KIND[r.type] : "\u00a0"}</small></span>
                </Link></li>
              );
            })}
            {queue.length > 5 && <li className="more"><Link href="/incidents">{plural(queue.length - 5, "more")} on the Incidents page</Link></li>}
          </ul>
        ) : <p className="lh-quiet">When another breach is reported, it is listed here.</p>}
        <Link href="/incidents" className="dash-pill sm lh-all"><Icon name="arrow" />See all {plural(open.length, "open incident")}<Pending /></Link>
      </section>

      {/* 3  Everything else that waits for you */}
      <section className="dash-panel lh-also" aria-labelledby="al-h" data-tour="side">
        <div className="dash-ph"><div><h2 id="al-h">Also for you</h2></div></div>
        {broke("tasks", "sets", "alerts") ? <p className="lh-quiet">Couldn&apos;t load this. Refresh to try again.</p> : items.length ? (
          <ul className="lh-items">
            {items.map((n) => (
              <li key={n.key} className={n.tone}><Link href={n.href}>
                {n.who ? <Avatar name={n.who} /> : <i />}<span><b>{n.title}</b><small>{n.sub}</small></span><em>{n.tag}</em><Pending />
              </Link></li>
            ))}
          </ul>
        ) : <p className="lh-quiet">Nothing else. No other task is late and every data set has an owner.</p>}
        <div className="lh-do">
          <h3>Quick actions</h3>
          <div><Link href="/inventory/new" className="dash-pill sm"><Icon name="db" />Add a data set<Pending /></Link>
            <Link href="/reports" className="dash-pill sm"><Icon name="chart" />Make a report<Pending /></Link>
            <Link href="/register" className="dash-pill sm"><Icon name="book" />Breach register<Pending /></Link>
            <Link href="/tasks" className="dash-pill sm"><Icon name="check" />All tasks<Pending /></Link></div>
        </div>
        <div className="lh-limits">
          <h3>The time limits</h3>
          <dl>{LIMITS.map((l) => <div key={l.a}><dt>{l.a}</dt><dd><b>{l.b}</b><small>{l.c}</small></dd></div>)}</dl>
        </div>
      </section>
      </div>

      {/* 4  Figures */}
      <section className="dash-panel lh-figs" aria-label="Figures">
        <Link href="/incidents" className="lh-fig">
          <span className="lh-fig-h">Open incidents</span>
          <b className="lh-num">{open.length}</b>
          <div className="obs-bystep lh-bars" aria-label="Open incidents by step">
            {byStep.map((s) => <div key={s.label} className={s.n ? "on" : undefined}><b>{s.n}</b><i style={{ height: `${6 + (s.n / stepMax) * 46}px` }} /><small>{s.label}</small></div>)}
          </div>
          <small className="lh-fig-s">{unassessed ? `${plural(unassessed, "incident")} not assessed yet` : "All assessed"}</small>
        </Link>
        <Link href="/register" className="lh-fig">
          <span className="lh-fig-h">Breaches begun, 6 months</span>
          <b className="lh-num">{monthTotal}</b>
          <div className="lh-bars spark" aria-label={d.byMonth.map((m) => `${mon.format(new Date(m.month))}: ${m.n}`).join(", ")}>
            {d.byMonth.map((m) => <div key={m.month} className={m.n ? "on" : undefined}><b>{m.n || ""}</b><i style={{ height: `${4 + (m.n / monthMax) * 48}px` }} /><small>{mon.format(new Date(m.month))}</small></div>)}
          </div>
          <small className="lh-fig-s">Closed ones included</small>
        </Link>
        <Link href="/inventory" className="lh-fig" data-tour="inventory">
          <span className="lh-fig-h">Personal data kept</span>
          <b className="lh-num">{d.sets}<small> data sets · {nf.format(records)} records</small></b>
          {broke("sets", "fields") ? <small className="lh-fig-s">Couldn&apos;t load</small> : <>
            <span className="lh-meter" aria-hidden="true"><i style={{ width: `${d.fieldTotal ? (d.fieldSensitive / d.fieldTotal) * 100 : 0}%` }} /></span>
            <small className="lh-key"><i />Sensitive fields: {d.fieldSensitive} · All fields: {d.fieldTotal}</small>
            <ul className="lh-sets">
              {[...d.dataSets].sort((a, b) => (b.records ?? 0) - (a.records ?? 0)).slice(0, 3).map((x) => (
                <li key={x.id}><span>{x.name}</span><b>{x.records != null ? nf.format(x.records) : "—"}</b></li>
              ))}
            </ul>
          </>}
        </Link>
      </section>
    </main>
  );
}
