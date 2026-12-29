import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import Icon from "@/components/app/hub/icons";
import ClockRing, { type RingTone } from "@/components/app/hub/ClockRing";
import { deadlineRows } from "@/components/app/hub/ClockPanel";
import Pending from "@/components/app/hub/Pending";
import { BREACH_STEPS, stepOf } from "@/lib/steps";
import { klDateTime, timeLeft } from "@/lib/incidents";
import type { Deadline } from "@/components/app/hub/ClockExplorer";
import { describeChange } from "@/lib/activity";
import { firstName } from "@/lib/names";
import Avatar from "@/components/app/Avatar";
import DataMap, { type MapIncident, type Tone } from "./DataMap";
import type { HomeData } from "./page";

// Home for the Compliance Officer and the Manager: one screen that fills the
// window. The data map is the main panel (where personal data is kept, and
// which of it an open breach touches); beside it the most urgent clock; under
// them the figures, what needs someone, and the latest alerts or activity.

const H = 3.6e6;
const kl = new Intl.DateTimeFormat("en-MY", { weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });
const nf = new Intl.NumberFormat("en-MY");
const mon = new Intl.DateTimeFormat("en-MY", { month: "short", timeZone: "Asia/Kuala_Lumpur" });
const KIND: Record<string, string> = { commissioner_72h: "Commissioner", subjects_7d: "People affected", followup_30d: "Further information" };
const RULES = [
  { a: "72 h", b: "Tell the Commissioner", l: "From when the business becomes aware" },
  { a: "7 days", b: "Tell the people affected", l: "If the breach is likely to cause them harm" },
  { a: "30 days", b: "Further information", l: "Anything not known at first, after the notice" },
];
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

type Inc = HomeData["incidents"][number];
/** The open deadline due first (provisional ones have not started). */
const runningDeadline = (ds: Deadline[]) => ds.filter((x) => x.status === "open" && !x.provisional).sort((a, b) => a.due_at.localeCompare(b.due_at))[0];

export default function Dashboard({ me, d }: { me: CurrentUser; d: HomeData }) {
  const now = Date.now();
  const open = d.incidents;
  const failed = new Set<string>((d as { failed?: string[] }).failed ?? []);
  const broke = (...k: string[]) => k.some((x) => failed.has(x));
  const manager = me.role === "manager";

  // How pressing each open incident is: by the deadline due first.
  const toneOf = (i: Inc): Tone => {
    const r = runningDeadline(i.deadlines);
    if (!r) return i.notifiedAt ? "done" : "idle";
    const ms = new Date(r.due_at).getTime() - now;
    return ms < 0 ? "late" : ms < 24 * H ? "warn" : "run";
  };
  const whenOf = (i: Inc) => {
    const r = runningDeadline(i.deadlines);
    if (!r) return stepOf(i.status, i.noNotice, i.redo) >= 4 ? "steps done" : "no clock yet";
    return timeLeft(r.due_at, now).text;
  };
  const due = (i: Inc) => { const r = runningDeadline(i.deadlines); return r ? new Date(r.due_at).getTime() : Infinity; };
  const ranked = [...open].sort((a, b) => due(a) - due(b));

  const mapIncidents: MapIncident[] = open.map((i) => ({
    id: i.id, code: i.code, tone: toneOf(i), when: whenOf(i),
    setIds: d.links.filter((l) => l.incident_id === i.id).map((l) => l.data_set_id),
  }));
  const places = new Set(d.dataSets.map((s) => s.place.trim().toLowerCase())).size;
  const inBreach = new Set(d.links.filter((l) => open.some((i) => i.id === l.incident_id)).map((l) => l.data_set_id)).size;

  // ---- the most urgent clock ----
  const focus = d.deadline?.incidents ?? null;
  const hoursLeft = d.deadline ? (new Date(d.deadline.due_at).getTime() - now) / H : null;
  const tone: RingTone = !d.deadline ? "idle" : hoursLeft! < 0 ? "late" : hoursLeft! < 24 ? "warn" : "run";
  const ring = !d.deadline ? { big: "None", small: "72-hour clock" }
    : hoursLeft! < 0 ? { big: timeLeft(d.deadline.due_at, now).text.replace(/ overdue$/, ""), small: "overdue" }
    : { big: hoursLeft! >= 1 ? `${Math.floor(hoursLeft!)} h` : "< 1 h", small: "left of 72" };
  const focusStep = focus ? stepOf(focus.status) : 0;
  const focusAction = manager
    ? d.approvals > 0 ? { href: "/approvals", label: d.approvals === 1 ? "Review the notice" : "Review the notices" } : focus ? { href: `/incidents/${focus.id}`, label: `Open ${focus.code}` } : null
    : focus ? { href: `/incidents/${focus.id}`, label: focusStep < 4 ? BREACH_STEPS[focusStep].label : `Open ${focus.code}` } : null;
  const next = ranked.filter((i) => runningDeadline(i.deadlines)).slice(0, 3);

  // ---- what needs someone, worst first ----
  const unassessed = open.filter((i) => i.status === "reported").length;
  const lateList = d.tasks.filter((t) => t.due_at && new Date(t.due_at).getTime() < now);
  const lateTasks = lateList.length, lateTask = lateList[0];
  type Need = { key: string; tone: Tone | "plain"; title: string; sub: string; tag: string; href: string; who?: string | null };
  const needs: Need[] = [
    // the most urgent incident is already in the clock panel, so it is left out here
    ...ranked.filter((i) => { const t = toneOf(i); return i.id !== focus?.id && (t === "late" || t === "warn"); }).map((i): Need => {
      const r = runningDeadline(i.deadlines)!;
      return { key: i.id, tone: toneOf(i), title: `${KIND[r.type]} notice for ${i.code}`, sub: i.title, tag: timeLeft(r.due_at, now).text, href: `/incidents/${i.id}` };
    }),
    ...(manager && d.approvals ? [{ key: "ap", tone: "warn" as const, title: `${d.approvals} to approve`, sub: "A notice is waiting for your approval", tag: "Approvals", href: "/approvals" }] : []),
    ...(!manager && unassessed ? [{ key: "un", tone: "plain" as const, title: `${plural(unassessed, "incident")} not assessed yet`, sub: "Confirm what was exposed, then run the assessment", tag: "Assess", href: "/incidents" }] : []),
    ...(lateTasks ? [{ key: "tk", tone: "late" as const, title: "A task is overdue", sub: lateTask ? `${lateTask.title} · ${lateTask.incidents?.code}` : `${plural(d.tasks.length, "open task")} in all`, tag: "Tasks", href: "/tasks", who: lateTask?.assignee }] : []),
    ...(!manager && d.noOwner ? [{ key: "ow", tone: "plain" as const, title: `${d.noOwner} without an owner`, sub: "Every data set needs someone responsible for it", tag: "Inventory", href: "/inventory" }] : []),
    ...(manager && d.leads === 0 ? [{ key: "ld", tone: "late" as const, title: "No active Compliance Officer", sub: "Nobody can handle a breach until one is invited", tag: "Users", href: "/users" }] : []),
  ];

  // ---- the feed ----
  const feed = manager
    ? d.audit.slice(0, 5).map((a) => ({ key: String(a.id), t: kl.format(new Date(a.created_at)), b: a.actor, s: lower(describeChange(a.table_name, a.action)) + (a.times > 1 ? ` (×${a.times})` : ""), who: a.actorName as string | null }))
    : open.flatMap((i) => [
        { at: i.reportedAt, b: i.code, s: i.reporter ? `reported by ${firstName(i.reporter)}` : "reported", who: i.reporter },
        ...(i.assessedAt ? [{ at: i.assessedAt, b: i.code, s: "assessed", who: null }] : []),
        ...(i.notifiedAt ? [{ at: i.notifiedAt, b: i.code, s: "notice sent to the Commissioner", who: null }] : []),
        ...i.deadlines.filter((x) => x.met_at && x.type !== "commissioner_72h").map((x) => ({ at: x.met_at!, b: i.code, s: x.type === "subjects_7d" ? "people affected told" : "further information sent", who: null as string | null })),
      ]).filter((e) => e.at).sort((a, b) => b.at!.localeCompare(a.at!)).slice(0, 5)
        .map((e, k) => ({ key: `${e.b}-${k}`, t: kl.format(new Date(e.at!)), b: e.b, s: e.s, who: e.who ?? null }));

  // ---- figures ----
  const byStep = [...BREACH_STEPS.map((s) => s.short), "Done"].map((label, k) => ({ label, n: open.filter((i) => stepOf(i.status, i.noNotice, i.redo) === k).length }));
  const stepMax = Math.max(1, ...byStep.map((s) => s.n));
  const monthMax = Math.max(1, ...d.byMonth.map((m) => m.n));
  const monthTotal = d.byMonth.reduce((a, m) => a + m.n, 0);

  // While little needs anyone: plain facts from the inventory and the deadlines.
  const sensSets = d.dataSets.filter((x) => x.sensitive > 0).length;
  const Quiet = () => (
    <ul className="dash-facts" aria-label="While it is quiet">
      <li><Link href="/inventory"><Icon name="db" /><span>Records held<b>{nf.format(d.dataSets.reduce((a, x) => a + (x.records ?? 0), 0))}</b></span></Link></li>
      <li><Link href="/inventory"><Icon name="lock" /><span>Data sets with sensitive fields<b>{sensSets} of {d.dataSets.length}</b></span></Link></li>
      <li><Link href="/tasks"><Icon name="check" /><span>Open tasks<b>{d.tasks.length}</b></span></Link></li>
    </ul>
  );

  return (
    <main id="main" className="dash">
      {/* 1  The data map */}
      <section className="dash-panel dash-map" aria-labelledby="map-h" data-tour="progress">
        <div className="dash-ph">
          <div>
            <h1 id="map-h">Where your personal data is</h1>
            <p>{broke("sets", "links") ? "Couldn't load the data map. Refresh to try again." : `${plural(d.dataSets.length, "data set")} in ${plural(places, "place")} · ${inBreach ? `${plural(inBreach, "data set")} in an open breach` : "none in an open breach"}`}</p>
          </div>
          <div className="dash-pills">
            <Link href="/inventory" className="dash-pill"><Icon name="db" />Data inventory<Pending /></Link>
            <Link href="/incidents" className="dash-pill"><Icon name="arrow" />See all {plural(open.length, "open incident")}<Pending /></Link>
          </div>
        </div>
        <DataMap sets={d.dataSets} incidents={mapIncidents} />
        <ul className="dash-legend" aria-label="Colours">
          <li className="late">Overdue</li><li className="warn">Under 24 h</li><li className="run">Clock running</li><li className="done">Notified</li><li>Not in a breach</li>
        </ul>
      </section>

      {/* 2  The most urgent clock */}
      <section className="dash-panel dash-clock obs-deadline" aria-labelledby="clk-h" data-tour="clock">
        <div className="dash-ph"><div><h2 id="clk-h">{focus ? "Most urgent" : "Deadlines"}</h2></div>
          {focus && <Link href={`/incidents/${focus.id}`} className="dash-pill sm"><Icon name="arrow" />Open</Link>}</div>
        <div className="dash-clock-top">
          <ClockRing tone={tone} used={hoursLeft === null ? 0 : Math.max(0, Math.min(72, 72 - hoursLeft))} big={ring.big} small={ring.small} size={118}
            label={d.deadline ? `72-hour clock: ${ring.big} ${ring.small}` : "No 72-hour clock running"} />
          <div className="dash-clock-what">
            <p className="sub">{broke("deadlines") ? "Couldn't load the deadlines" : focus ? <><b>{focus.code}</b>{focus.title}</> : <>No 72-hour clock is running.{next.length ? " Other deadlines are below." : ""}</>}</p>
            {focus && (
              <ol className="dash-steps" aria-label={`Step ${focusStep + 1} of 4: ${BREACH_STEPS[Math.min(focusStep, 3)].label}`}>
                {BREACH_STEPS.map((st, k) => <li key={st.short} className={k < focusStep ? "done" : k === focusStep ? "now" : undefined}><i />{st.short}</li>)}
              </ol>
            )}
          </div>
        </div>
        <dl className="dash-dl">
          {(focus ? deadlineRows(focus.deadlines ?? [], now).map((r) => ({ k: r.key, a: r.span, b: r.name, c: r.state, t: r.tone ?? "", l: r.line }))
            : next.map((i) => { const r = runningDeadline(i.deadlines)!; const left = timeLeft(r.due_at, now); return { k: i.id, a: i.code, b: KIND[r.type], c: left.text, t: left.overdue ? "late" : "", l: `Due ${klDateTime.format(new Date(r.due_at))}` }; })
          ).map((r) => (
            <div key={r.k}><dt><span>{r.a}</span>{r.b}</dt><dd><b className={r.t}>{r.c}</b><small>{r.l}</small></dd></div>
          ))}
          {!focus && next.length === 0 && <div><dt><span>—</span>Nothing is due</dt><dd><small>When a breach is reported, its clock starts here.</small></dd></div>}
          {/* with no clock running, the panel says what the limits are */}
          {!focus && RULES.slice(0, Math.max(0, 3 - next.length)).map((r) => (
            <div key={r.a} className="rule"><dt><span>{r.a}</span>{r.b}</dt><dd><small>{r.l}</small></dd></div>
          ))}
        </dl>
        <div className="dash-row">
          {focusAction && <Link href={focusAction.href} className={`dash-cta ${tone}`}>{focusAction.label}<Icon name="chev" /><Pending /></Link>}
        </div>
      </section>

      {/* 3  Figures */}
      <section className="dash-panel dash-figs" aria-label="Figures" data-tour="side">
        <Link href="/incidents" className="dash-tile">
          <span className="dash-tile-h"><Icon name="alert" />Open incidents</span>
          <b className="dash-num">{open.length}</b>
          <div className="obs-bystep dash-bars" aria-label="Open incidents by step">
            {byStep.map((s) => <div key={s.label} className={s.n ? "on" : undefined}><i style={{ height: `${8 + (s.n / stepMax) * 30}px` }} /><small>{s.label}</small><b>{s.n}</b></div>)}
          </div>
        </Link>
        <Link href="/register" className="dash-tile">
          <span className="dash-tile-h"><Icon name="chart" />Breaches begun, 6 months</span>
          <b className="dash-num">{monthTotal}</b>
          <div className="dash-spark" aria-label={d.byMonth.map((m) => `${mon.format(new Date(m.month))}: ${m.n}`).join(", ")}>
            {d.byMonth.map((m) => <div key={m.month}><i style={{ height: `${4 + (m.n / monthMax) * 34}px` }} className={m.n ? "on" : undefined} /><small>{mon.format(new Date(m.month))}</small></div>)}
          </div>
        </Link>
        {manager ? (
          <Link href="/users" className="dash-tile">
            <span className="dash-tile-h"><Icon name="users" />Team</span>
            <b className="dash-num">{d.people}</b>
            <p className="dash-tile-s">{broke("people", "invites") ? "Couldn't load" : <>{d.people} active member{d.people === 1 ? "" : "s"}{d.invites ? ` · ${d.invites} invite${d.invites === 1 ? "" : "s"} pending` : ""}</>}</p>
          </Link>
        ) : (
          <Link href="/inventory" className="dash-tile">
            <span className="dash-tile-h"><Icon name="db" />Data sets</span>
            <b className="dash-num">{d.sets}</b>
            <p className="dash-tile-s">{broke("sets", "fields") ? "Couldn't load" : <>Sensitive fields: {d.fieldSensitive} · All fields: {d.fieldTotal}</>}</p>
            <span className="dash-meter" aria-hidden="true"><i style={{ width: `${d.fieldTotal ? (d.fieldSensitive / d.fieldTotal) * 100 : 0}%` }} /></span>
          </Link>
        )}
      </section>

      {/* 4  What needs someone */}
      <section className="dash-panel dash-needs" aria-labelledby="need-h">
        <div className="dash-ph"><div><h2 id="need-h">Needs attention</h2></div>
          <Link href="/incidents" className="dash-pill sm"><Icon name="arrow" />View all</Link></div>
        {broke("incidents", "tasks") ? <p className="dash-quiet">Couldn&apos;t load this. Refresh to try again.</p> : needs.length ? (
          <><ul className="dash-need">
            {needs.slice(0, 3).map((n) => (
              <li key={n.key} className={n.tone === "late" || n.tone === "warn" ? `solid ${n.tone}` : n.tone}>
                <Link href={n.href}>{n.who ? <Avatar name={n.who} /> : <i />}<span><b>{n.title}</b><small>{n.sub}</small></span><em>{n.tag}</em><Pending /></Link>
              </li>
            ))}
          </ul>
          {needs.length < 3 && <Quiet />}
          {needs.length > 3 && <ul className="dash-more" aria-label="Also">{needs.slice(3).map((n) => <li key={n.key} className={n.tone}><Link href={n.href}><i />{n.title}</Link></li>)}</ul>}
          </>
        ) : (
          <><div className="dash-calm">
            <span className="dash-orb" aria-hidden="true"><Icon name="check" /></span>
            <p><b>Nothing needs anyone right now</b>No deadline is close and no task is late.</p>
          </div><Quiet /></>
        )}
      </section>

      {/* 5  The latest alerts, or for the Manager the activity log */}
      <section className="dash-panel dash-feed" aria-labelledby="feed-h">
        <div className="dash-ph"><div><h2 id="feed-h">{manager ? "Latest activity" : "What happened"}</h2></div>
          <Link href={manager ? "/home?panel=feed" : "/notifications"} className="dash-pill sm"><Icon name="arrow" />{manager ? "View all" : "Alerts"}</Link></div>
        {broke(manager ? "audit" : "incidents") ? <p className="dash-quiet">Couldn&apos;t load this.</p> : feed.length ? (
          <ul className="dash-feedl">
            {feed.map((f) => <li key={f.key}><Avatar name={f.who} /><span><b>{f.b}</b> {f.s}</span><time>{f.t}</time></li>)}
          </ul>
        ) : <p className="dash-quiet">{manager ? "No changes yet." : `Nothing yet, ${firstName(me.fullName)}. Each report, assessment and notice shows here.`}</p>}
      </section>
    </main>
  );
}
