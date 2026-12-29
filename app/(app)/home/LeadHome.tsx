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
import { lowerFirst, ringOf, timeLeft } from "@/lib/incidents";
import type { Deadline } from "@/components/app/hub/ClockExplorer";
import { firstName } from "@/lib/names";
import type { HomeData } from "./page";
import "./lead.css";

// Home for the Compliance Officer: a simple front page to the system. In five
// seconds it answers what the system does and who it is for, what to do next
// (the breach that needs them first, or Report a breach), and shows every
// page this role can open, each in its own rounded box. The three pages with
// figures behind them (Incidents, Breach register, Reports) get bigger boxes
// with one familiar chart each; the whole box still opens the page.

const H = 3.6e6;
const KIND: Record<string, string> = { commissioner_72h: "Commissioner notice", subjects_7d: "Notice to the people affected", followup_30d: "Further information" };
const mon = new Intl.DateTimeFormat("en-MY", { month: "short", timeZone: "Asia/Kuala_Lumpur" });
const day = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", timeZone: "Asia/Kuala_Lumpur" });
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
};
// A soft icon tint per page, so the boxes are told apart at a glance (never
// red: rose means late).
const TINT: Record<string, string> = { "/report": "blue", "/incidents": "indigo", "/inventory": "violet", "/tasks": "teal", "/register": "sky", "/reports": "blue", "/notifications": "violet", "/settings": "slate" };
// The pages that get a bigger box with a chart, in this order; then two small
// boxes with one figure each; the rest are slides in one card (as najwa's
// picture: a wide box and a tall one on top, three across below).
const CHARTED = ["/incidents", "/register", "/reports"];
const FIGURED = ["/tasks", "/inventory"];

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
  const ranked = [...open].sort((a, b) => Number(done(a)) - Number(done(b)) || due(a) - due(b) || b.reportedAt.localeCompare(a.reportedAt));

  // What to do next: the breach with the Commissioner deadline due first (the
  // legal hard limit); with none running, the most pressing unfinished one.
  const focusId = d.deadline?.incidents?.id ?? ranked[0]?.id ?? null;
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
  const figured = FIGURED.map((h) => features.find((f) => f.href === h)).filter((f): f is (typeof features)[number] => !!f);
  const plain = features.filter((f) => !CHARTED.includes(f.href) && !FIGURED.includes(f.href));
  // The figure of each small box: a number, what it counts, and the part that needs action.
  const FIGURE: Record<string, { n: string; of: string; note: string | null; late?: boolean }> = {
    "/tasks": broke("tasks") ? { n: "–", of: "couldn't load", note: null } : { n: String(tasksOpen), of: tasksOpen === 1 ? "open task" : "open tasks", note: tasksLate ? `${tasksLate} overdue` : tasksOpen ? "none overdue" : null, late: tasksLate > 0 },
    "/inventory": broke("sets") ? { n: "–", of: "couldn't load", note: null } : { n: String(d.sets), of: d.sets === 1 ? "data set" : "data sets", note: d.noOwner ? `${d.noOwner} with no owner` : d.fieldSensitive ? `${d.fieldSensitive} sensitive fields` : null, late: d.noOwner > 0 },
  };
  // One slide per remaining page; the one that needs action comes first.
  const SLIDE: Record<string, Omit<Slide, "key" | "href" | "label" | "icon" | "tint">> = {
    "/report": { big: "72 h", text: "Tell us the moment a breach happens. Anyone can report, and the Commissioner must hear within 72 hours.", cta: "Report a breach" },
    "/notifications": { big: unread ? `${unread} unread` : "All read", text: unread ? "Reminders before each deadline and things that need you." : "Reminders before each deadline arrive here and on the bell.", cta: "Open notifications" },
    "/settings": { big: "Your profile", text: "Your details and how you sign in. Every change is written to the activity log.", cta: "Open settings" },
  };
  const slides: Slide[] = plain.filter((f) => SLIDE[f.href])
    .map((f) => ({ key: f.href, href: f.href, label: f.label, icon: PAGE_ICON[f.href] ?? "home", tint: TINT[f.href], ...SLIDE[f.href] }))
    .sort((a, b) => Number(b.key === "/notifications" && (unread ?? 0) > 0) - Number(a.key === "/notifications" && (unread ?? 0) > 0));

  // the figures behind the three charts
  const rowOf = (i: Inc): BreachRow => {
    const r = runningDeadline(i.deadlines), k = stepOf(i.status, i.noNotice, i.redo), t = toneOf(i);
    const ring = r ? ringOf(r, now) : { share: 0, short: k >= 4 ? "✓" : "–" };
    const time = r ? timeLeft(r.due_at, now).text : i.noNotice ? "no notice needed" : k >= 4 ? "all notices sent" : "no time limit running";
    return { id: i.id, code: i.code, title: i.title, step: k < 4 ? `Step ${k + 1} of 4: ${BREACH_STEPS[k].label}` : r ? `All four steps done, ${KIND[r.type].startsWith("Commissioner") ? KIND[r.type] : lowerFirst(KIND[r.type])} due` : "All four steps done", tone: t,
      share: ring.share, short: ring.short, time: time.charAt(0).toUpperCase() + time.slice(1), at: Math.min(k, 4),
      detail: `reported by ${i.reporter ?? "a former user"}, ${day.format(new Date(i.reportedAt))}` };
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

  return (
    <main id="main" className="dash lh fp">
      {/* 1  What this is and who it is for */}
      <section className="dash-panel fp-hello" aria-labelledby="fx-h">
        <span className="fp-orb" aria-hidden="true"><Icon name="shield" /></span>
        <div className="fp-says">
          <p className="fp-hi">Welcome, {firstName(me.fullName)} · Compliance Officer</p>
          <h1 id="fx-h">Handle personal data breaches within the PDPA time limits.</h1>
        </div>
        <p className="fp-for">For Malaysian small businesses: know where personal data is kept, report a breach fast and tell the Commissioner within 72 hours.</p>
      </section>

      {/* 2  What to do next */}
      <section className={`dash-panel fp-next ${tone}`} aria-labelledby="nx-h" data-tour="clock">
        <div className="fp-head">
          <h2 id="nx-h">What to do next</h2>
          {focus && others > 0 && <Link href="/incidents" className="lh-link">{plural(others, "more open breach", "more open breaches")}<Icon name="arrow" /><Pending /></Link>}
        </div>
        {broke("incidents", "deadlines") ? <p className="lh-quiet">Couldn&apos;t load the open breaches. Refresh the page to try again.</p> : focus ? <>
          <div className="fp-what">
            <small><b>{focus.code}</b> · {step < 4 ? `Step ${step + 1} of 4 · ${BREACH_STEPS[step].short}` : run ? `All four steps done · ${KIND[run.type]} still due` : "All four steps done"}</small>
            <p>{focus.title}</p>
            <ol className="fp-steps" aria-label="The four steps">
              {BREACH_STEPS.map((x, k) => <li key={x.short} className={k < step ? "done" : k === step ? "now" : undefined}><i aria-hidden="true" />{x.short}<span className="sr-only">{k < step ? ", done" : k === step ? ", current step" : ""}</span></li>)}
            </ol>
          </div>
          <div className="fp-row">
            <div className={`fp-time ${tone}`}><b>{time.charAt(0).toUpperCase() + time.slice(1)}</b><small>{timeSub}</small></div>
            <Link href={`/incidents/${focus.id}`} className="dash-cta" data-tour="progress">{step < 4 ? BREACH_STEPS[step].label : `Open ${focus.code}`}<Icon name="chev" /><Pending /></Link>
          </div>
        </> : <>
          <div className="fp-what"><small>No open breach</small><p>Nothing needs you right now.</p></div>
          <div className="fp-row">
            <p className="fp-calm">If something goes wrong with personal data, report it straight away: the 72 hours start when the business finds out.</p>
            <Link href="/report" className="dash-cta">Report a breach<Icon name="chev" /><Pending /></Link>
          </div>
        </>}
      </section>

      {/* 3  Everything this role can do: each page in its own box */}
      <section className="fp-all" aria-labelledby="all-h" data-tour="features">
        <h2 id="all-h">Everything you can do</h2>
        <ul>
          {charted.map((f) => (
            <li key={f.href} className="big">
              <Link href={f.href} className="dash-panel fp-box">
                <span className="fp-bh">
                  <i aria-hidden="true" className={TINT[f.href]}><Icon name={PAGE_ICON[f.href] ?? "home"} /></i>
                  <span><b>{f.label}</b><span>{ABOUT[f.href]}</span></span>
                  {figOf(f.href) ?? <em aria-hidden="true"><Icon name="arrow" /></em>}
                </span>
                {chartOf(f.href)}
                <Pending />
              </Link>
            </li>
          ))}
          {figured.length > 0 && (
            <li className="figs">
              {figured.map((f) => { const g = FIGURE[f.href]; return (
                <Link key={f.href} href={f.href} className="dash-panel fp-box fp-fig" data-tour={f.href === "/inventory" ? "inventory" : undefined}>
                  <span className="fp-bh">
                    <i aria-hidden="true" className={TINT[f.href]}><Icon name={PAGE_ICON[f.href] ?? "home"} /></i>
                    <span><b>{f.label}</b><span>{ABOUT[f.href]}</span></span>
                  </span>
                  <span className="fp-fig-n"><b>{g.n}</b>{g.of}{g.note && <em className={g.late ? "late" : undefined}>{g.note}</em>}</span>
                  <Pending />
                </Link>
              ); })}
            </li>
          )}
          {slides.length > 0 && <li className="ins-li"><Insights slides={slides} title="Also for you" /></li>}
        </ul>
      </section>
    </main>
  );
}
