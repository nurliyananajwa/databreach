import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import Icon from "@/components/app/hub/icons";
import { Empty } from "@/components/app/hub/ui";
import type { RingTone } from "@/components/app/hub/ClockRing";
import ClockPanel, { deadlineRows, type DlRow } from "@/components/app/hub/ClockPanel";
import { BREACH_STEPS, stepOf } from "@/lib/steps";
import { describeChange } from "@/lib/activity";
import Pending from "@/components/app/hub/Pending";
import type { HomeData } from "./page";
import { firstName } from "@/lib/names";
import { alertLabel, klDateTime, timeLeft } from "@/lib/incidents";
import type { Deadline } from "@/components/app/hub/ClockExplorer";
import "./home.css";
import Dashboard from "./Dashboard";

// Home has one main thing: the console at the top, which shows the most urgent
// incident and its 72-hour clock (or that all is clear), with the one thing to
// do. Under it, the other open incidents, and what is waiting on whom.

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
  if (lead && panel !== "feed") return <Dashboard me={me} d={d} />;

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

  const waitingCode = open.find((i) => i.id === d.approvalIncident)?.code ?? null;
  const greeting =
    me.role === "staff"
      ? { t: `Hello, ${first}`, p: "Something wrong with personal data? Report it straight away, even if you are not sure. The Compliance Officer takes it from there." }
      : focus
        ? me.role === "manager"
          ? d.approvals > 0
            ? { t: `${d.approvals === 1 ? "A notice is" : `${d.approvals} notices are`} waiting for your approval`, p: `${waitingCode ? `${waitingCode}: the` : "The"} Compliance Officer has drafted ${d.approvals === 1 ? "it" : "them"}. ${d.approvals === 1 ? "It" : "They"} can't go out until you approve.` }
            : { t: `${focus.code} is with the Compliance Officer`, p: focusStep < 4 ? `They are on step ${focusStep + 1} of 4: ${BREACH_STEPS[focusStep].label.toLowerCase()}. You'll be alerted when the Commissioner notice needs your approval.` : "Nothing is needed from you yet." }
          : { t: `Good to see you, ${first}`, p: `Next for ${focus.code}: ${BREACH_STEPS[Math.min(focusStep, 3)].label.toLowerCase()}. ${overdueH > 0 ? "Its Commissioner notice is overdue." : `The Commissioner notice is due in ${timeLeft(d.deadline!.due_at, now).text.replace(" left", "")}.`}` }
        : { t: `Hello, ${first}`, p: open.length ? `${open.length} incident${open.length > 1 ? "s are" : " is"} still open. ${open.length > 1 ? "Their" : "Its"} next deadlines are on the right.` : "No open incidents. A good time to keep your data inventory up to date." };
  const action =
    me.role === "staff" ? { href: "/report", label: "Report a breach" }
    : me.role === "manager" && d.approvals > 0 ? { href: "/approvals", label: d.approvals === 1 ? "Review the notice" : "Review the notices" }
    : focus ? { href: `/incidents/${focus.id}`, label: `Open ${focus.code}` } : null;

  // The console already says the focus incident's clock, so its deadline alerts are left out here.
  const alerts = d.alerts.filter((a) => !(focus && a.kind === "deadline" && a.message.startsWith(`${focus.code}:`)));
  const feedTitle = me.role === "manager" ? "Activity log" : "Alerts";
  const feed = (max: number) => me.role === "manager"
    ? d.audit.length
      ? d.audit.slice(0, max).map((a) => <li key={a.id}><time>{kl.format(new Date(a.created_at))}</time><span><b>{a.actor}</b> {lower(describeChange(a.table_name, a.action))}{a.times > 1 ? ` (×${a.times})` : ""}</span></li>)
      : null
    : alerts.length
      ? alerts.slice(0, max).map((a) => <li key={a.id} className={a.level !== "info" ? "urgent" : undefined}><time>{kl.format(new Date(a.created_at))}</time><span><b>{alertLabel(a)}</b> {a.message}</span></li>)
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

  // ---- the console: the most urgent clock, said once ----
  const tone: RingTone = !d.deadline ? "idle" : overdueH > 0 ? "late" : hoursLeft! < 24 ? "warn" : "run";
  const lateText = overdueH > 0 ? timeLeft(d.deadline!.due_at, now).text : "";
  // With no 72-hour clock, the ring says only that: other deadlines may still run.
  const ring = d.deadline
    ? overdueH > 0
      ? { big: lateText.replace(/ overdue$/, ""), small: "overdue" }
      : { big: hoursLeft! >= 1 ? `${Math.floor(hoursLeft!)} h` : `${Math.max(1, Math.floor(hoursLeft! * 60))} min`, small: "left of 72" }
    : { big: "None", small: "72-hour clock" };
  const KIND_NAME: Record<string, string> = { commissioner_72h: "Commissioner", subjects_7d: "People affected", followup_30d: "Further information" };
  const nextRows: DlRow[] = ranked.map((i) => ({ i, r: runningDeadline(i.deadlines) })).filter((x) => x.r).slice(0, 3).map(({ i, r }) => {
    const left = timeLeft(r!.due_at, now);
    return { key: i.id, span: i.code, name: KIND_NAME[r!.type] ?? "Deadline", state: left.text, tone: left.overdue ? "late" : new Date(r!.due_at).getTime() - now < DAY ? "warn" : "", line: `Due ${klDateTime.format(new Date(r!.due_at))}` };
  });
  const side = lead
    ? focus
      ? { title: `${focus.code} deadlines`, rows: deadlineRows(focus.deadlines ?? [], now) }
      : { title: nextRows.length ? "Next deadlines" : "Deadlines", rows: nextRows.length ? nextRows : [{ key: "none", span: "—", name: "Nothing is due", state: "", line: "When a breach is reported, its clock starts here." }] }
    : { title: "After you report", rows: [
        { key: "a", span: "72 h", name: "The Commissioner is told", state: "", line: "If the breach is likely to cause harm" },
        { key: "b", span: "7 days", name: "The people affected are told", state: "", line: "If significant harm is likely" },
        { key: "c", span: "30 days", name: "Any further information", state: "", line: "Anything not known at first, within 30 days of the Commissioner notice" },
      ] as DlRow[] };
  const byStep = [...BREACH_STEPS.map((s) => s.short), "Done"].map((label, k) => ({ label, n: open.filter((i) => stepOf(i.status, i.noNotice) === k).length }));
  const others = ranked.filter((i) => i.id !== focus?.id).slice(0, 6);

  const timeText = (i: Inc) => {
    const r = runningDeadline(i.deadlines);
    if (!r) return { t: stepOf(i.status, i.noNotice) >= 4 ? "Steps done" : "No clock", c: "" };
    const left = timeLeft(r.due_at, now);
    const kind = r.type === "commissioner_72h" ? "Commissioner" : r.type === "subjects_7d" ? "People affected" : "Further information";
    return { t: `${kind} · ${left.text}`, c: left.overdue ? "late" : (new Date(r.due_at).getTime() - now) / H < 24 ? "warn" : "" };
  };
  const Steps = ({ at, light }: { at: number; light?: boolean }) => (
    <ol className={`home-steps${light ? " light" : ""}`} aria-label={at < 4 ? `Step ${at + 1} of 4: ${BREACH_STEPS[at].label}` : "All four steps done"}>
      {BREACH_STEPS.map((st, k) => <li key={st.short} className={k < at ? "done" : k === at ? "now" : undefined}><i />{light && st.short}</li>)}
    </ol>
  );

  return (
    <main id="main" className="hub-main home">
      <section className={`home-console${lead ? " obs-deadline" : ""}`} aria-labelledby="con-h" data-tour="clock">
        <div className="home-console-text">
          {lead ? (focus ? <>
            <p className="eyebrow"><span className={`lamp ${tone}`} />Most urgent</p>
            <h1 id="con-h">{focus.title}</h1>
            <p className="sub"><b>{focus.code}</b> · business became aware {klDateTime.format(new Date(focus.aware_at))}</p>
            <Steps at={focusStep} light />
            <p className="note">{overdueH > 0 ? lateAdvice(focus.status, me.role) : greeting.p}</p>
            <div className="row">
              {action && <Link href={action.href} className="con-btn">{action.label}<Icon name="chev" /><Pending /></Link>}
              <Link href="/report" className="con-btn ghost" data-tour="report"><Icon name="plus" />Report a breach<Pending /></Link>
            </div>
          </> : <>
            <p className="eyebrow"><span className="lamp idle" />{broke("deadlines") ? "Couldn't load the deadlines" : "Today"}</p>
            <h1 id="con-h">{greeting.t}</h1>
            <p className="sub">{greeting.p}</p>
            <div className="row">
              <Link href="/report" className="con-btn" data-tour="report"><Icon name="plus" />Report a breach<Pending /></Link>
              <Link href={me.role === "dp_lead" ? "/inventory" : "/incidents"} className="con-btn ghost">{me.role === "dp_lead" ? "Data inventory" : "All incidents"}<Pending /></Link>
            </div>
          </>) : <>
            <p className="eyebrow"><span className="lamp idle" />You can report any time</p>
            <h1 id="con-h">{greeting.t}</h1>
            <p className="sub">{greeting.p}</p>
            <div className="row"><Link href="/report" className="con-btn" data-tour="report"><Icon name="plus" />Report a breach<Pending /></Link></div>
          </>}
        </div>
        <ClockPanel title={side.title} rows={side.rows} clock={lead
          ? { tone, used: hoursUsed, big: ring.big, small: ring.small, label: d.deadline ? `72-hour clock: ${ring.big} ${ring.small}` : "No 72-hour clock running" }
          : { tone: "idle", used: 0, big: "72 h", small: "the legal limit", label: "Breaches must reach the Commissioner within 72 hours" }} />
      </section>

      <div className={`home-grid${lead ? "" : " staff"}`}>
        <div className="home-col">
        {lead ? (
          <section className="hub-card home-list" aria-labelledby="list-h" data-tour="progress">
            <div className="home-list-head">
              <h2 id="list-h">{focus ? "Also open" : "Open incidents"}<span className="n">{others.length}</span></h2>
              <div className="obs-bystep" aria-label="Open incidents by step">
                {byStep.map((s) => <div key={s.label} className={s.n ? "on" : undefined}><small>{s.label}</small><b>{s.n}</b></div>)}
              </div>
            </div>
            {broke("incidents") ? <Failed /> : others.length ? (
              <ul className="home-rows">
                {others.map((i) => {
                  const k = stepOf(i.status, i.noNotice);
                  const t = timeText(i);
                  return (
                    <li key={i.id}><Link href={`/incidents/${i.id}`}>
                      <span className="who"><span className="code">{i.code}</span><b>{i.title}</b><small>{k < 4 ? `Step ${k + 1} of 4 · ${BREACH_STEPS[k].label}` : "All four steps done"}{k < 4 ? ` · ${who(k)}` : ""}</small></span>
                      <Steps at={k} />
                      <span className={`when ${t.c}`}>{t.t}</span>
                      <Pending />
                    </Link></li>
                  );
                })}
              </ul>
            ) : <p className="home-quiet">{open.length ? "Nothing else is open." : "No open incidents. When a breach is reported it appears here, with its step and the time left."}</p>}
            <Link href="/incidents" className="home-more">See all {open.length} open incident{open.length === 1 ? "" : "s"}<Icon name="arrow" /><Pending /></Link>
          </section>
        ) : (
          <section className="hub-card home-list" aria-labelledby="mine-h">
            <div className="home-list-head"><h2 id="mine-h">My reports</h2></div>
            {broke("incidents") ? <Failed /> : open.length ? (
              <ul className="home-rows">
                {open.slice(0, 5).map((i) => {
                  const k = stepOf(i.status, i.noNotice);
                  return (
                    <li key={i.id}><Link href="/my-reports">
                      <span className="who"><span className="code">{i.code}</span><b>{i.title}</b><small>{k < 4 ? `Step ${k + 1} of 4 · ${BREACH_STEPS[k].label}` : "All four steps done"}</small></span>
                      <Steps at={k} />
                    </Link></li>
                  );
                })}
              </ul>
            ) : <p className="home-quiet">Nothing reported yet. Reports you make show their progress here.</p>}
            <Link href="/my-reports" className="home-more">All my reports<Icon name="arrow" /><Pending /></Link>
          </section>
        )}
        <section className="hub-card" aria-labelledby="feed-h2" data-tour="side">
            <h2 id="feed-h2" className="home-h">{me.role === "manager" ? "Latest activity" : "Latest alerts"}</h2>
            {broke(me.role === "manager" ? "audit" : "alerts") ? <Failed /> : feed(3) ? <ul className="home-feed">{feed(3)}</ul>
              : <p className="home-quiet">{me.role === "manager" ? "No changes yet. Every change is logged and can never be edited." : "No alerts. You'll be reminded 24 hours and 6 hours before a deadline."}</p>}
            <Link href="/home?panel=feed" className="home-more">See all {lower(feedTitle)}<Icon name="arrow" /></Link>
        </section>
        </div>

        <div className="home-side">
          <section className="hub-card" aria-labelledby="who-h" data-tour={me.role === "dp_lead" ? "inventory" : "approve"}>
            <h2 id="who-h" className="home-h">{lead ? "Waiting on" : "My tasks"}</h2>
            {lead ? (
              <ul className="home-who">
                <li><Link href="/incidents"><span className="ic"><Icon name="person" /></span><span><b>{me.role === "dp_lead" ? "You, Compliance Officer" : "Compliance Officer"}</b>
                  <small>{todo.length ? `${todo.length} incident${todo.length === 1 ? "" : "s"} to move` : "Nothing to move"}</small>
                  {me.role === "dp_lead" && unassessed > 0 && <small className="late">{unassessed} incident{unassessed === 1 ? "" : "s"} not assessed yet</small>}</span></Link></li>
                <li><Link href="/approvals"><span className="ic"><Icon name="stamp" /></span><span><b>{me.role === "manager" ? "You, Manager" : "Manager"}</b>
                  {me.role === "manager"
                    ? <small className={d.approvals ? "late" : undefined}>{broke("approvals") ? "Couldn't load" : `${d.approvals} to approve`}</small>
                    : <small>Approves the Commissioner notice</small>}</span></Link></li>
                <li><Link href="/tasks"><span className="ic"><Icon name="check" /></span><span><b>Tasks</b>
                  <small className={lateTasks ? "late" : undefined}>{broke("tasks") ? "Couldn't load" : lateTasks ? "A task is overdue" : `${d.tasks.length} open`}</small></span></Link></li>
                {me.role === "dp_lead" ? (
                  <li><Link href="/inventory"><span className="ic"><Icon name="db" /></span><span><b>Data inventory</b>
                    {broke("sets", "fields") ? <small>Couldn&apos;t load</small> : <>
                      <small>{d.sets} data set{d.sets === 1 ? "" : "s"} · Sensitive fields: {d.fieldSensitive} · All fields: {d.fieldTotal}</small>
                      <small className={d.noOwner ? "late" : undefined}>{d.noOwner} without an owner</small></>}</span></Link></li>
                ) : (
                  <li><Link href="/users"><span className="ic"><Icon name="users" /></span><span><b>Team</b>
                    {broke("people", "invites") ? <small>Couldn&apos;t load</small> : <>
                      <small>{d.people} active member{d.people === 1 ? "" : "s"}{d.invites ? ` · ${d.invites} invite${d.invites === 1 ? "" : "s"} pending` : ""}</small>
                      {d.leads === 0 && <small className="late">No active Compliance Officer</small>}</>}</span></Link></li>
                )}
              </ul>
            ) : broke("tasks") ? <Failed /> : d.tasks.length ? (
              <ul className="home-who">
                {d.tasks.map((t) => {
                  const late = t.due_at && new Date(t.due_at).getTime() < now;
                  return <li key={t.id}><Link href="/tasks"><span className="ic"><Icon name="check" /></span><span><b>{t.title}</b><small className={late ? "late" : undefined}>{t.incidents?.code}{t.due_at ? ` · ${late ? "was due" : "due"} ${kl.format(new Date(t.due_at))}` : ""}</small></span></Link></li>;
                })}
              </ul>
            ) : <p className="home-quiet">Nothing has been given to you.</p>}
            {!lead && lateTasks > 0 && <p className="home-quiet late">A task is overdue</p>}
          </section>

        </div>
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
