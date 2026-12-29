import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import Icon, { PAGE_ICON } from "@/components/app/hub/icons";
import type { RingTone } from "@/components/app/hub/ClockRing";
import { MENU } from "@/lib/roles";
import { BreachList, Gauge, KindColumns, type BreachRow } from "@/components/app/Charts";
import Insights, { type Slide } from "@/components/app/Insights";
import { KIND_GROUPS } from "@/lib/kinds";
import Pending from "@/components/app/hub/Pending";
import { BREACH_STEPS, stepOf } from "@/lib/steps";
import { ringOf, timeLeft } from "@/lib/incidents";
import type { Deadline } from "@/components/app/hub/ClockExplorer";
import { firstName } from "@/lib/names";
import { describeChange } from "@/lib/activity";
import type { HomeData } from "./page";
import "./lead.css";

// Home for the Compliance Officer and the Manager: a simple front page to the system. In five
// seconds it answers what the system does and who it is for, what to do next
// (the breach that needs them first, or Report a breach), and shows every
// page this role can open, each in its own rounded box. The three pages with
// figures behind them (Incidents, Breach register, Reports) get bigger boxes
// with one familiar chart each; the whole box still opens the page. For the
// Manager, What to do next leads with a notice waiting for approval.

const H = 3.6e6;
const KIND: Record<string, string> = { commissioner_72h: "Commissioner notice", subjects_7d: "Notice to the people affected", followup_30d: "Further information" };
const mon = new Intl.DateTimeFormat("en-MY", { month: "short", timeZone: "Asia/Kuala_Lumpur" });
const day = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", timeZone: "Asia/Kuala_Lumpur" });
const dayTime = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

type Inc = HomeData["incidents"][number];
/** The open deadline due first (provisional ones have not started). */
const runningDeadline = (ds: Deadline[]) => ds.filter((x) => x.status === "open" && !x.provisional).sort((a, b) => a.due_at.localeCompare(b.due_at))[0];
type Tone = RingTone;

// What each page is for, in a few words. Keys are the real routes (lib/roles.ts).
const ABOUT: Record<string, string> = {
  "/report": "Tell us the moment it happens. Anyone can.",
  "/incidents": "Every breach, its time limits and the four steps to close it.",
  "/inventory": "Where personal data is kept, and who owns it.",
  "/tasks": "Jobs for each breach, and when they are due.",
  "/register": "Every breach and every notice, as the law asks.",
  "/reports": "Breaches by month, type and status, ready to print.",
  "/notifications": "Reminders before each deadline.",
  "/settings": "Your details and how you sign in.",
  "/approvals": "Commissioner notices and reports waiting for you.",
  "/users": "Who can sign in, and their role.",
  "/audit": "Every change anyone makes. It can never be edited.",
};
// A soft icon tint per page, so the boxes are told apart at a glance (never
// red: rose means late).
const TINT: Record<string, string> = { "/report": "blue", "/incidents": "indigo", "/inventory": "violet", "/tasks": "teal", "/register": "sky", "/reports": "blue", "/notifications": "violet", "/settings": "slate", "/approvals": "blue", "/users": "teal", "/audit": "slate" };
// The pages that get a box with a chart; every other page is a slide in the
// "Also for you" card. All on three equal columns (najwa's picture).
const CHARTED = ["/incidents", "/register", "/reports"];
// where each chart box sits: the gauge beside the next step, the others below
const PLACE: Record<string, string> = { "/register": "fp-side", "/incidents": "fp-b1", "/reports": "fp-b2" };

export default function LeadHome({ me, d }: { me: CurrentUser; d: HomeData }) {
  const now = Date.now();
  const failed = new Set<string>((d as { failed?: string[] }).failed ?? []);
  const broke = (...k: string[]) => k.some((x) => failed.has(x));
  const open = d.incidents;
  const manager = me.role === "manager";

  const toneOf = (i: Inc): Tone => {
    const r = runningDeadline(i.deadlines);
    if (!r) return stepOf(i.status, i.noNotice, i.redo) >= 4 ? "done" : "idle";
    const ms = new Date(r.due_at).getTime() - now;
    return ms < 0 ? "late" : ms < 24 * H ? "warn" : "run";
  };
  const due = (i: Inc) => { const r = runningDeadline(i.deadlines); return r ? new Date(r.due_at).getTime() : Infinity; };
  const done = (i: Inc) => stepOf(i.status, i.noNotice, i.redo) >= 4;
  const ranked = [...open].sort((a, b) => Number(done(a)) - Number(done(b)) || due(a) - due(b) || b.reportedAt.localeCompare(a.reportedAt));

  // What to do next: the breach with the Commissioner deadline due first (the
  // legal hard limit); with none running, the most pressing unfinished one.
  // For the Manager, a notice waiting for approval comes first.
  const approving = manager && d.approvals > 0 && open.some((i) => i.id === d.approvalIncident);
  const focusId = (approving ? d.approvalIncident : null) ?? d.deadline?.incidents?.id ?? ranked[0]?.id ?? null;
  const focus = open.find((i) => i.id === focusId) ?? null;
  const others = open.length - (focus ? 1 : 0);
  const run = focus ? (focus.deadlines.find((x) => x.type === "commissioner_72h" && x.status === "open" && !x.provisional) ?? runningDeadline(focus.deadlines)) : undefined;
  const tone: Tone = focus ? (run ? toneOf({ ...focus, deadlines: [run] }) : toneOf(focus)) : "idle";
  const step = focus ? stepOf(focus.status, focus.noNotice, focus.redo) : 0;
  // only what is true: a running limit, or why there is none
  const time = run ? timeLeft(run.due_at, now).text : focus?.noNotice ? "No notice needed" : step >= 4 ? "All notices sent" : "No time limit running";
  const timeSub = run ? KIND[run.type] : focus?.noNotice ? "The assessment found no one must be told" : step >= 4 ? "Every notice this breach needs is sent" : "No deadline is open for this breach now";

  // small live counts, only where they help
  const tasksOpen = Object.values(d.tasksBy).reduce((t, c) => t + c.open, 0);
  const tasksLate = Object.values(d.tasksBy).reduce((t, c) => t + c.late, 0);
  const unread = d.unread; // the bell's rule, so the two always agree
  const lateOpen = open.filter((i) => toneOf(i) === "late").length;
  const features = MENU.filter((m) => m.href !== "/home" && m.roles.includes(me.role));
  const charted = CHARTED.map((h) => features.find((f) => f.href === h)).filter((f): f is (typeof features)[number] => !!f);
  const plain = features.filter((f) => !CHARTED.includes(f.href));
  // One slide per remaining page; what needs action comes first: overdue
  // tasks, then unread notifications, then data sets with no owner.
  const SLIDE: Record<string, Omit<Slide, "key" | "href" | "label" | "icon" | "tint"> & { urgent?: number }> = {
    "/tasks": broke("tasks") ? { big: "–", text: "Couldn't load the tasks.", cta: "Open tasks" }
      : { big: tasksLate ? `${tasksLate} overdue` : tasksOpen ? `${tasksOpen} open` : "None open", late: tasksLate > 0, urgent: tasksLate > 0 ? 3 : 0,
          text: tasksOpen ? `${plural(tasksOpen, "follow-up task")} for the open breaches${tasksLate ? ", some past their due date" : ""}.` : "Jobs for each breach, and when they are due, appear here.", cta: "Open tasks" },
    "/inventory": broke("sets") ? { big: "–", text: "Couldn't load the data sets.", cta: "Open the data inventory" }
      : { big: d.noOwner ? `${d.noOwner} with no owner` : plural(d.sets, "data set"), late: d.noOwner > 0, urgent: d.noOwner > 0 ? 1 : 0,
          text: d.noOwner ? `Of ${plural(d.sets, "data set")}, ${d.noOwner === 1 ? "one has" : `${d.noOwner} have`} nobody responsible for it. Give each one an owner.` : `Where personal data is kept, and who owns it. ${d.fieldSensitive} sensitive ${d.fieldSensitive === 1 ? "field" : "fields"} listed.`, cta: "Open the data inventory" },
    "/notifications": { big: unread ? `${unread} unread` : "All read", urgent: (unread ?? 0) > 0 ? 2 : 0, text: unread ? "Reminders before each deadline and things that need you." : "Reminders before each deadline arrive here and on the bell.", cta: "Open notifications" },
    "/report": { big: "72 h", text: "Tell us the moment a breach happens. Anyone can report, and the Commissioner must hear within 72 hours.", cta: "Report a breach" },
    "/settings": { big: "Your profile", text: "Your details and how you sign in. Every change is written to the activity log.", cta: "Open settings" },
    "/approvals": { big: d.approvals ? `${d.approvals} waiting` : "Nothing waiting", urgent: d.approvals ? 3 : 0, late: d.approvals > 0,
      text: d.approvals ? "Commissioner notices or reports waiting for your approval." : "Commissioner notices and reports that need your approval arrive here.", cta: "Open approvals" },
    "/users": broke("people") ? { big: "–", text: "Couldn't load the users.", cta: "Open users" }
      : d.leads === 0 ? { big: "No Compliance Officer", late: true, urgent: 4, text: "Nobody can handle a breach until a Compliance Officer is invited.", cta: "Invite one" }
      : { big: plural(d.people, "person", "people"), text: d.invites ? `Active now, and ${plural(d.invites, "invitation")} not yet accepted.` : "Active now. Invite someone or change a role here.", cta: "Open users" },
    "/audit": broke("audit") ? { big: "–", text: "Couldn't load the audit log.", cta: "Open the audit log" }
      : d.audit[0] ? { big: `${d.audit[0].actor}`, text: `${describeChange(d.audit[0].table_name, d.audit[0].action)}, ${dayTime.format(new Date(d.audit[0].created_at))}. The latest of every change, locked.`, cta: "Open the audit log" }
      : { big: "Quiet", text: "Every change anyone makes is listed here and can never be edited.", cta: "Open the audit log" },
  };
  // the notice already leading What to do next is not repeated as a slide
  const slides: Slide[] = plain.filter((f) => SLIDE[f.href] && !(approving && f.href === "/approvals"))
    .map((f) => ({ key: f.href, href: f.href, label: f.label, icon: PAGE_ICON[f.href] ?? "home", tint: TINT[f.href], ...SLIDE[f.href] }))
    .sort((a, b) => (SLIDE[b.key].urgent ?? 0) - (SLIDE[a.key].urgent ?? 0));
  // the figures behind the three charts
  const rowOf = (i: Inc): BreachRow => {
    const r = runningDeadline(i.deadlines), k = stepOf(i.status, i.noNotice, i.redo), t = toneOf(i);
    const ring = r ? ringOf(r, now) : { share: 0, short: k >= 4 ? "✓" : "–" };
    const time = r ? timeLeft(r.due_at, now).text : i.noNotice ? "no notice needed" : k >= 4 ? "all notices sent" : "no time limit running";
    return { id: i.id, code: i.code, title: i.title, step: k < 4 ? `Step ${k + 1} · ${BREACH_STEPS[k].short}` : r ? `${KIND[r.type]} due` : "All steps done", tone: t,
      share: ring.share, short: ring.short, time: time.charAt(0).toUpperCase() + time.slice(1),
      detail: `by ${firstName(i.reporter ?? "") || "a former user"}, ${day.format(new Date(i.reportedAt))}` };
  };
  const SHOW = 4;
  // the breach in What to do next is not listed again (unless it is the only one)
  const rest = ranked.filter((i) => i.id !== focus?.id);
  const notices = d.record.onTime + d.record.late + d.record.overdue;
  const begun = d.byMonth.reduce((t, m) => t + m.n, 0);

  // The big box's one figure, at the right of its heading.
  const figOf = (href: string) =>
    href === "/incidents" ? (broke("incidents") ? null : <p className="fp-num"><b>{open.length}</b>open{lateOpen ? <em>{lateOpen} overdue</em> : null}</p>)
    : href === "/reports" ? (broke("months") ? null : <p className="fp-num"><b>{begun}</b>in 6 months</p>)
    : null;
  const chartOf = (href: string) => {
    if (href === "/incidents") return broke("incidents") ? <p className="lh-quiet">Couldn&apos;t load the open breaches.</p> : <>
      {open.length ? <BreachList rows={(rest.length ? rest : ranked).slice(0, SHOW).map(rowOf)} total={(rest.length ? rest : ranked).length} lead={focus && rest.length ? `Besides ${focus.code}, shown above${rest.length <= 2 ? `: ${rest.length === 1 ? "the only other one" : "the only other two"}` : ""}` : "The only open breach"} /> : <p className="fp-none">No open breaches. Nothing is waiting.</p>}
    </>;
    if (href === "/register") return broke("notices72") ? <p className="lh-quiet">Couldn&apos;t load the notices.</p> : <>
      <Gauge value={notices ? Math.floor((d.record.onTime / notices) * 100) : null} label={notices ? `${d.record.onTime} of ${notices} Commissioner notices sent within 72 hours` : "No Commissioner notice due yet"} />
      <dl className="fp-trio">
        <div><dt>On time</dt><dd>{d.record.onTime}</dd></div>
        <div><dt>Late</dt><dd>{d.record.late}</dd></div>
        <div className={d.record.overdue ? "late" : undefined}><dt>Overdue now</dt><dd>{d.record.overdue}</dd></div>
      </dl>
    </>;
    return broke("months") ? <p className="lh-quiet">Couldn&apos;t load the months.</p> : <>
      <div className={`fp-chart${begun ? "" : " empty"}`} data-empty="None in the last 6 months">
        <KindColumns kinds={[...KIND_GROUPS]} months={d.byMonth.map((m, k) => ({ label: mon.format(new Date(m.month)), now: k === d.byMonth.length - 1, n: m.n, parts: KIND_GROUPS.map((g) => ({ key: g.key, n: m.kinds[g.key] })) }))} />
      </div>
    </>;
  };

  // The focus breach's three time limits, for the wide next-step block.
  const LIMITS = [["commissioner_72h", "72 h", "Commissioner"], ["subjects_7d", "7 days", "People affected"], ["followup_30d", "30 days", "Further information"]] as const;
  // With no open breach, the same row says what the law asks of any breach.
  const RULES = [
    { span: "72 h", name: "Commissioner", what: "Tell the Commissioner", when: "From when the business becomes aware" },
    { span: "7 days", name: "People affected", what: "Tell the people affected", when: "If significant harm is likely" },
    { span: "30 days", name: "Further information", what: "Send what was missing", when: "After the Commissioner's notice" },
  ];
  const limitOf = (type: string) => {
    const x = focus?.deadlines.find((y) => y.type === type);
    if (!x) return { state: "None", note: "Not set" };
    if (x.status === "met") return { state: "Sent", note: x.met_at ? day.format(new Date(x.met_at)) : "" };
    if (x.status === "missed") return { state: "Sent late", note: x.met_at ? day.format(new Date(x.met_at)) : "" };
    if (x.status === "not_required") return { state: "Not needed", note: "By the decision" };
    if (x.provisional) return { state: "Not started", note: "Starts when the Commissioner is told" };
    // the running one's time left is already the big figure above: say its date
    const t = timeLeft(x.due_at, now);
    return { state: `Due ${dayTime.format(new Date(x.due_at))}`, note: t.overdue ? "Overdue" : "Running now", late: t.overdue };
  };

  return (
    <main id="main" className="dash lh fp">
      {/* 1  What this is and who it is for: a plain page title, no box */}
      <header className="fp-title">
        <h1 id="fx-h">Welcome, {firstName(me.fullName)}</h1>
        {manager
          ? <p><b>Manager</b> · Approve Commissioner notices and reports, and see that every breach is handled within the PDPA time limits.</p>
          : <p><b>Compliance Officer</b> · Handle personal data breaches within the PDPA time limits: know where personal data is kept, and tell the Commissioner within 72 hours.</p>}
      </header>

      {/* 2  What to do next: two columns wide, the one strong block */}
      <section className={`dash-panel fp-next ${tone}`} aria-labelledby="nx-h" data-tour="clock">
        <div className="fp-head">
          <h2 id="nx-h">What to do next</h2>
          {approving && d.approvals > 1 ? <Link href="/approvals" className="lh-link">{d.approvals - 1} more waiting<Icon name="arrow" /><Pending /></Link>
          : focus && others > 0 && <Link href="/incidents" className="lh-link">{plural(others, "more open breach", "more open breaches")}<Icon name="arrow" /><Pending /></Link>}
        </div>
        {broke("incidents", "deadlines") ? <p className="lh-quiet">Couldn&apos;t load the open breaches. Refresh the page to try again.</p> : focus ? <>
          <div className="fp-what">
            <small><b>{focus.code}</b> · {approving ? "A notice is waiting for your approval" : step < 4 ? `Step ${step + 1} of 4 · ${BREACH_STEPS[step].short}` : run ? `All four steps done · ${KIND[run.type]} still due` : "All four steps done"}</small>
            <p>{focus.title}</p>
            <ol className="fp-steps" aria-label="The four steps">
              {BREACH_STEPS.map((x, k) => <li key={x.short} className={k < step ? "done" : k === step ? "now" : undefined}><i aria-hidden="true" />{x.short}<span className="sr-only">{k < step ? ", done" : k === step ? ", current step" : ""}</span></li>)}
            </ol>
          </div>
          <div className="fp-row">
            <div className={`fp-time ${tone}`}><b>{time.charAt(0).toUpperCase() + time.slice(1)}</b><small>{timeSub}</small></div>
            {approving ? <Link href="/approvals" className="dash-cta" data-tour="progress">Review the notice<Icon name="chev" /><Pending /></Link>
              : <Link href={`/incidents/${focus.id}`} className="dash-cta" data-tour="progress">{step < 4 && !manager ? BREACH_STEPS[step].label : `Open ${focus.code}`}<Icon name="chev" /><Pending /></Link>}
          </div>
          <dl className="fp-limits" aria-label={`The time limits of ${focus.code}`}>
            {LIMITS.map(([type, span, name]) => { const l = limitOf(type); return (
              <div key={type} className={"late" in l && l.late ? "late" : undefined}><dt><span>{span}</span>{name}</dt><dd><b>{l.state}</b><small>{l.note}</small></dd></div>
            ); })}
          </dl>
        </> : <>
          <div className="fp-what"><small>No open breach</small><p>Nothing needs you right now.</p></div>
          <div className="fp-row">
            <p className="fp-calm">If something goes wrong with personal data, report it straight away: the 72 hours start when the business finds out.</p>
            <Link href="/report" className="dash-cta">Report a breach<Icon name="chev" /><Pending /></Link>
          </div>
          <dl className="fp-limits" aria-label="The time limits for every breach">
            {RULES.map((r) => <div key={r.span}><dt><span>{r.span}</span>{r.name}</dt><dd><b>{r.what}</b><small>{r.when}</small></dd></div>)}
          </dl>
        </>}
      </section>

      {/* 3  Everything this role can do: three boxes with a chart, and the rest as slides */}
      <section className="fp-all" aria-labelledby="all-h" data-tour="features">
        <h2 id="all-h">Everything you can do</h2>
        {charted.map((f) => (
          <Link key={f.href} href={f.href} className={`dash-panel fp-box ${PLACE[f.href]}`}>
            <span className="fp-bh">
              <i aria-hidden="true" className={TINT[f.href]}><Icon name={PAGE_ICON[f.href] ?? "home"} /></i>
              <span><b>{f.label}</b><span>{ABOUT[f.href]}</span></span>
              {figOf(f.href) ?? <em aria-hidden="true"><Icon name="arrow" /></em>}
            </span>
            {chartOf(f.href)}
            <Pending />
          </Link>
        ))}
        {slides.length > 0 && <div className="fp-ins"><Insights slides={slides} title="Also for you" /></div>}
      </section>
    </main>
  );
}
