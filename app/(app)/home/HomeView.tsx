import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import PageHeader from "@/components/app/PageHeader";
import Icon from "@/components/app/hub/icons";
import { Bars, Card, Empty, Meter } from "@/components/app/hub/ui";
import CountUp from "@/components/app/hub/CountUp";
import ClockExplorer from "@/components/app/hub/ClockExplorer";
import IncidentSteps from "@/components/app/hub/IncidentSteps";
import { describeChange } from "@/lib/activity";
import Pending from "@/components/app/hub/Pending";
import type { HomeData } from "./page";
import { firstName } from "@/lib/names";
import { alertLabel, klDateTime, timeLeft } from "@/lib/incidents";
import "./observatory.css";

const kl = new Intl.DateTimeFormat("en-MY", { weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });
const STEP: Record<string, number> = { reported: 0, assessing: 1, decided: 2, notified: 3, follow_up: 3, closed: 4 };
const STATUS_LABEL: Record<string, string> = { reported: "Reported", assessing: "Assessing", decided: "Decided", notified: "Notified", follow_up: "Follow-up", closed: "Closed" };
// The same plain stages as the My reports page.
const MY_STAGE = ["Reported", "Being checked", "Decided", "Notified"];
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export default function HomeView({ me, d, panel }: { me: CurrentUser; d: HomeData; panel?: string }) {
  const first = firstName(me.fullName);
  const open = d.incidents;

  // ---- the running clock (most urgent open incident) ----
  const now = Date.now();
  const hoursLeft = d.deadline ? Math.max(0, (new Date(d.deadline.due_at).getTime() - now) / 3.6e6) : null;
  const hoursUsed = hoursLeft === null ? 0 : Math.min(72, 72 - hoursLeft);
  // How far past the 72 hours, so an old breach does not just read "72 h used".
  const overdueH = d.deadline ? Math.max(0, (now - new Date(d.deadline.due_at).getTime()) / 3.6e6) : 0;

  const greeting =
    me.role === "staff"
      ? { t: `Hello, ${first}.`, p: "Something wrong with personal data? Report it straight away, even if you are not sure. The Compliance Officer takes it from there." }
      : d.deadline
        ? { t: `${d.deadline.incidents?.code} needs attention.`, p: `Commissioner notification clock: ${timeLeft(d.deadline.due_at, now).text}. Open the incident to review the response.` }
        : { t: `Hello, ${first}.`, p: open.length ? `${open.length} open incident${open.length > 1 ? "s" : ""}, no deadline running right now.` : "No open incidents. A good time to keep your data inventory up to date." };

  // Prioritise the current deadline, then the newest other visible incident.
  // Staff retain their existing reports-only destination; no new query or permission.
  const radarFocus = me.role !== "staff" ? d.deadline?.incidents : null;
  const radarMarkers = [
    ...(radarFocus ? [radarFocus] : []),
    ...open.filter((i) => i.id !== radarFocus?.id),
  ].slice(0, 2).map((i) => ({
    id: i.id, code: i.code, status: STATUS_LABEL[i.status] ?? i.status,
    href: me.role === "staff" ? "/my-reports" : `/incidents/${i.id}`,
    hot: i.id === radarFocus?.id && hoursUsed >= 48,
  }));

  const view = panel === "feed" ? "feed" : "overview";
  const waitH = d.oldestDraft ? Math.floor((now - new Date(d.oldestDraft).getTime()) / 3.6e6) : 0;
  const unassessed = open.filter((i) => i.status === "reported").length;
  const top = open.find((i) => i.id === radarFocus?.id) ?? open[0];
  const recent = top ? [top, ...open.filter((i) => i.id !== top.id)].slice(0, 4) : [];
  // Which cards could not load their data (see load() in page.tsx).
  const failed = new Set<string>((d as { failed?: string[] }).failed ?? []);
  const broke = (...keys: string[]) => keys.some((k) => failed.has(k));
  const Failed = () => <Empty icon="alert" title="Couldn't load this" body="Refresh the page to try again." />;
  // Only claim an all-clear if the incident and deadline queries succeeded.
  const calm = me.role !== "staff" && !d.deadline && open.length === 0 && !broke("incidents", "deadlines") && (me.role !== "manager" || (!broke("approvals") && d.approvals === 0));
  // Small to-do list under the alerts, from real data only.
  const attention: { href: string; label: string; text: string }[] = me.role === "staff" ? [] : [
    ...(me.role === "dp_lead" && d.noOwner ? [{ href: "/inventory?view=no-owner", label: "Inventory", text: `${d.noOwner} data set${d.noOwner === 1 ? " has" : "s have"} no owner` }] : []),
    ...(unassessed ? [{ href: "/incidents", label: "Incidents", text: `${unassessed} incident${unassessed === 1 ? "" : "s"} not assessed yet` }] : []),
    ...(me.role === "dp_lead" && d.sets === 0 ? [{ href: "/inventory/new", label: "Inventory", text: "Your inventory is empty" }] : []),
    ...(d.tasks.some((t) => t.due_at && new Date(t.due_at).getTime() < now) ? [{ href: "/tasks", label: "Tasks", text: "A task is overdue" }] : []),
  ];

  const feedTitle = me.role === "manager" ? "Activity log" : "Alerts";
  const feedSub = me.role === "manager" ? "Locked: entries can never be edited" : "Deadlines and reminders for you";
  const feed = (max: number) => (
    <div className="hub-ledger">
      {me.role === "manager"
        ? d.audit.length
          ? d.audit.slice(0, max).map((a) => (
              <div key={a.id} className="hub-row">
                <time>{kl.format(new Date(a.created_at))}</time>
                <p><b>{a.actor}</b> {lower(describeChange(a.table_name, a.action))}{a.times > 1 ? ` (×${a.times})` : ""}</p>
              </div>
            ))
          : <Empty icon="list" title="Quiet so far" body="Every change anyone makes is listed here, and can never be edited." />
        : d.alerts.length
          ? d.alerts.slice(0, max).map((a) => (
              <div key={a.id} className={`hub-row${a.level !== "info" ? " urgent" : ""}`}>
                <time>{kl.format(new Date(a.created_at))}</time>
                <p><b>{alertLabel(a)}</b> {a.message}</p>
              </div>
            ))
          : <Empty icon="bell" title="No alerts" body={me.role === "staff" ? "Tasks given to you show up here." : "You'll be reminded 24 hours and 6 hours before a deadline."} />}
    </div>
  );

  return (
    <>
      <PageHeader
        title={greeting.t}
        intro={greeting.p}
        eyebrow={me.orgName}
        big
        variant="observatory"
        radarMarkers={radarMarkers}
        action={
          me.role === "staff"
            ? { href: "/report", label: "Report a breach", tour: "report" }
            : d.deadline?.incidents
              ? { href: `/incidents/${d.deadline.incidents.id}`, label: `Open ${d.deadline.incidents.code}`, urgent: true }
              : undefined
        }
        meta={<>
          <span>Signed in as <b>{me.role === "dp_lead" ? "Compliance Officer" : me.role === "manager" ? "Manager" : "Staff"}</b></span>
          {d.deadline && <span className="warn">{hoursLeft! <= 0 ? "Overdue" : "Clock running"}</span>}
        </>}
      />


      <main id="main" className="hub-main observatory-main">
        <div className="observatory-toolbar">
          <nav aria-label="Home views">
            <Link href="/home" scroll={false} aria-current={view === "overview" ? "page" : undefined}>Overview</Link>
            <Link href="/home?panel=feed" scroll={false} aria-current={view === "feed" ? "page" : undefined}>{feedTitle}</Link>
          </nav>
          <Link className="observatory-all" href={me.role === "staff" ? "/my-reports" : "/incidents"}>
            {me.role === "staff" ? "View my reports" : "View all incidents"}<Icon name="chev" />
          </Link>
        </div>
        {view === "feed" ? (
          <section className="hub-card hub-view" aria-labelledby="feed-h">
            <div className="hub-ch"><div>
              <h2 id="feed-h"><Icon name={me.role === "manager" ? "list" : "bell"} />{feedTitle}</h2>
              <p className="sub">{feedSub}</p>
            </div></div>
            {broke(me.role === "manager" ? "audit" : "alerts") ? <Failed /> : feed(20)}
            {me.role === "manager" && d.audit.length > 0 && <Link href="/audit" className="hub-back">See the full audit log</Link>}
          </section>
        ) : (
        <div className="observatory-workspace">
          {me.role !== "staff" && attention.length > 0 && (
            <section className="obs-attn" aria-labelledby="attn-h">
              <h2 id="attn-h"><Icon name="alert" />Needs your attention</h2>
              <ul>{attention.map((a) => <li key={a.href + a.text}><Link href={a.href}>{a.text}<Icon name="chev" /></Link></li>)}</ul>
            </section>
          )}
          <div className={`observatory-priority${me.role === "staff" ? " staff" : ""}`}>
            {me.role === "staff" ? (
              <>
              <Card icon="inbox" title="My reports" sub="What happened after you reported" href="/my-reports"  delay={0.12}>
                {broke("incidents") ? <Failed /> : open.length ? (
                  <ul className="hub-myrep">
                    {open.slice(0, 3).map((i) => {
                      const at = Math.min(3, STEP[i.status] ?? 0);
                      return (
                        <li key={i.id}>
                          <p><span className="code">{i.code}</span> {i.title}</p>
                          <ol aria-label={`Stage: ${MY_STAGE[at]}`}>{MY_STAGE.map((st, k) => <li key={st} className={k < at ? "done" : k === at ? "now" : undefined}>{st}</li>)}</ol>
                        </li>
                      );
                    })}
                  </ul>
                ) : <Empty icon="inbox" title="Nothing reported" body="Reports you make will show their progress here." />}
              </Card>
              <Card icon="check" title="My tasks" sub="Given to you during a breach" href="/tasks"  delay={0.19}>
                {broke("tasks") ? <Failed /> : d.tasks.length ? <TaskRows tasks={d.tasks} /> : <Empty icon="check" title="No tasks" body="Nothing has been given to you. You're all clear." />}
              </Card>
              </>
            ) : (
              <>
              {calm ? (
                <Card tour="clock" icon="shield" title="Breach response" sub="No incident open, no 72-hour clock running" className="obs-deadline" delay={0.05}>
                  <div className="hub-calm">
                    <p>{me.role === "manager"
                      ? "When the Compliance Officer drafts a notice, it waits here for your approval. The 72-hour clock keeps running while it waits."
                      : "If something goes wrong with personal data, report it straight away. The 72-hour clock counts from when the business became aware, not from when it is reported."}</p>
                    <Link href="/report" className="hub-btn soft">Report a breach<Pending /></Link>
                  </div>
                </Card>
              ) : (<>
              <Card tour="clock" icon="clock" title="Response deadline" className="obs-deadline" sub={d.deadline ? `${d.deadline.incidents?.code} · due ${klDateTime.format(new Date(d.deadline.due_at))}` : "Commissioner deadline"} href={d.deadline?.incidents ? `/incidents/${d.deadline.incidents.id}` : undefined} delay={0.05}>
                {broke("deadlines") ? <Failed /> : d.deadline ? (
                  <>
                    {!d.deadline.incidents && (overdueH > 0
                      ? <p className="hub-big"><CountUp value={overdueH >= 24 ? Math.floor(overdueH / 24) : Math.floor(overdueH)} /><small>{overdueH >= 24 ? (overdueH < 48 ? "day overdue" : "days overdue") : "h overdue"}</small><span className="hub-dot warn" title={timeLeft(d.deadline.due_at, now).text}>!</span></p>
                      : <p className="hub-big"><CountUp value={Math.floor(hoursUsed)} /><small>h used</small>{hoursLeft! < 24 && <span className="hub-dot warn" title={timeLeft(d.deadline.due_at, now).text}>!</span>}</p>)}
                    {d.deadline.incidents ? (
                      <ClockExplorer code={d.deadline.incidents.code} awareAt={d.deadline.incidents.aware_at} deadlines={d.deadline.incidents.deadlines ?? []} nowMs={now} />
                    ) : (
                      <Bars n={72} on={Math.floor(hoursUsed)} hotFrom={48} />
                    )}
                    {overdueH > 0 && <p className="obs-next">{lateAdvice(d.deadline.incidents?.status, me.role)}</p>}
                  </>
                ) : (
                  <Empty icon="clock" title="No clock running" body="When a breach is reported, its 72-hour countdown starts here." />
                )}
              </Card>

              </>)}

              <Card tour="progress" className="obs-progress" icon="alert" title="Incident progress" sub={top ? `${top.code} · ${top.title}` : "The four steps of every breach"} href={top ? `/incidents/${top.id}` : undefined} delay={0.33}>
                {broke("incidents") ? <Failed /> : top ? (
                  <>
                    <div className="hub-figs">
                      {top.people !== null
                        ? <p className="hub-big"><CountUp value={top.people} /><small>people affected</small></p>
                        : <p className="hub-unknown"><b>Not counted yet</b><small>People affected</small></p>}
                      <dl>
                        <div><dt>Data sets</dt><dd>{top.places}</dd></div>
                        <div><dt>Stage</dt><dd>{STATUS_LABEL[top.status] ?? top.status}</dd></div>
                      </dl>
                    </div>
                    <IncidentSteps at={Math.min(3, STEP[top.status] ?? 0)} dates={[top.reportedAt, top.assessedAt, top.notifiedAt, null]} />
                  </>
                ) : (
                  <>
                    <p className="muted" style={{ fontSize: 13, margin: "14px 0 4px" }}>No open incident. Click a step to see how every breach is handled.</p>
                    <IncidentSteps at={null} />
                  </>
                )}
              </Card>
              <Card icon="alert" title="Open incidents" sub="Recent open incidents" href="/incidents" className="obs-incidents" delay={0.19}>
                {broke("incidents") ? <Failed /> : recent.length ? (
                  <>
                    <ul className="observatory-incidents">
                      {recent.map((i) => (
                        <li key={i.id}>
                          <Link href={`/incidents/${i.id}`}>
                            <span className="obs-incident-copy"><b>{i.code}</b><span>{i.title}</span></span>
                            <span className={`obs-incident-status${i.status === "reported" ? " warn" : ""}`}>{STATUS_LABEL[i.status] ?? i.status}</span>
                            <Icon name="chev" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : <Empty icon="alert" title="No open incidents" body="Nothing to respond to right now." href="/report" cta="Report a breach" />}
              </Card>
              </>
            )}
          </div>
          <div className={`observatory-secondary${me.role === "staff" ? " staff" : ""}`}>
          <section className="hub-card obs-feed" style={{ animationDelay: ".26s" }} data-tour="side">
            <div className="hub-ch">
              <div>
                <h2><Icon name={me.role === "manager" ? "list" : "bell"} />{feedTitle}</h2>
                <p className="sub">{feedSub}</p>
              </div>
            </div>
            {broke(me.role === "manager" ? "audit" : "alerts") ? <Failed /> : feed(5)}
            {me.role === "manager" && d.audit.length > 0 && <Link href="/audit" className="hub-back">See the full audit log</Link>}
          </section>

            {me.role !== "staff" && (
              <div className="observatory-operations">
              {me.role === "manager" && (broke("approvals") || d.approvals > 0) && (
                <Card tour="approve" icon="stamp" title="Waiting for you" sub="Notice drafts to approve" href="/approvals" delay={0.12}>
                  {broke("approvals") ? <Failed /> : (
                    <>
                      <p className="hub-big"><CountUp value={d.approvals} /><small>to approve</small><span className="hub-dot warn">!</span></p>
                      <div className="hub-legend"><span>Oldest waiting {waitH} h</span><span>72 h</span></div>
                      <Bars n={72} on={Math.min(72, waitH)} hotFrom={24} />
                      <Link href="/approvals" className="hub-btn">Review {d.approvals === 1 ? "the draft" : "drafts"}<Pending /></Link>
                    </>
                  )}
                </Card>
              )}
              {me.role === "dp_lead" && (
                <Card tour="inventory" icon="db" title="Data inventory" sub="Where personal data is kept" href="/inventory" delay={0.12}>
                  {broke("sets", "fields") ? <Failed /> : d.sets ? (
                    <>
                      <p className="hub-big"><CountUp value={d.sets} /><small>data set{d.sets === 1 ? "" : "s"}</small>{d.noOwner > 0 && <Link href="/inventory?view=no-owner" className="inv-flag warn hub-owner-warn">{d.noOwner} without an owner</Link>}</p>
                      <div className="hub-legend"><span>Sensitive fields: {d.fieldSensitive}</span><span>All fields: {d.fieldTotal}</span></div>
                      <Meter value={d.fieldSensitive} max={d.fieldTotal} label={`${d.fieldSensitive} of ${d.fieldTotal} fields are sensitive`} />
                    </>
                  ) : (
                    <Empty icon="db" title="Start your inventory" body="List where personal data lives. Incidents start from this list." href="/inventory" cta="Add a data set" />
                  )}
                </Card>
              )}
              {(broke("tasks") || d.tasks.length > 0) && (
                <Card icon="check" title={me.role === "manager" ? "Open tasks" : "Tasks"} sub="Follow-up work during a breach" href="/tasks" delay={0.19}>
                  {broke("tasks") ? <Failed /> : <TaskRows tasks={d.tasks} />}
                </Card>
              )}
              {/* Calm items share one card instead of each getting a large empty box. */}
              {(me.role === "manager" || (!broke("tasks") && d.tasks.length === 0)) && <section className="hub-card obs-glance" style={{ animationDelay: ".26s" }} data-tour={me.role === "manager" && d.approvals === 0 ? "approve" : undefined}>
                <div className="hub-ch"><div>
                  <h2><Icon name="check" />At a glance</h2>
                  <p className="sub">{me.role === "manager" ? "Approvals, tasks and your team" : "Tasks and follow-up work"}</p>
                </div></div>
                <ul className="obs-glance-list">
                  {me.role === "manager" && !broke("approvals") && d.approvals === 0 && (
                    <li><Link href="/approvals"><span className="ic"><Icon name="stamp" /></span><span><b>Nothing to approve</b><small>Notice drafts wait here. The clock keeps running while they wait.</small></span><Icon name="chev" /></Link></li>
                  )}
                  {!broke("tasks") && d.tasks.length === 0 && (
                    <li><Link href="/tasks"><span className="ic"><Icon name="check" /></span><span><b>No open tasks</b><small>Tasks given during an incident appear with their owner and due date.</small></span><Icon name="chev" /></Link></li>
                  )}
                  {me.role === "manager" && (
                    <li><Link href="/users"><span className="ic"><Icon name="users" /></span>{broke("people", "invites")
                      ? <span><b>Team</b><small>Couldn&apos;t load this. Refresh to try again.</small></span>
                      : <span><b>{d.people} active member{d.people === 1 ? "" : "s"}</b><small className={d.leads === 0 ? "warn" : undefined}>{d.leads === 0 ? "No active Compliance Officer: nobody can handle a breach" : `${d.invites} invite${d.invites === 1 ? "" : "s"} pending`}</small></span>}<Icon name="chev" /></Link></li>
                  )}
                </ul>
              </section>}
              </div>
            )}
          </div>
        </div>
        )}
      </main>
    </>
  );
}

// What to do once the 72-hour window has passed, by where the incident is: the
// Commissioner can't be told before the breach is assessed and a decision recorded.
function lateAdvice(status: string | undefined, role: string) {
  const late = "The 72-hour window has passed.";
  if (role === "manager") return `${late} Approve the Commissioner notice as soon as the Compliance Officer sends it.`;
  if (role === "staff") return `${late} The Compliance Officer is handling it. Add anything you know to the incident straight away.`;
  if (status === "reported") return `${late} Confirm what was exposed and run the assessment first, then record the decision.`;
  if (status === "assessing") return `${late} Finish the assessment and record the decision, so the Commissioner notice can go out.`;
  return `${late} Send the Commissioner notice as soon as you can and record the reason for the delay.`;
}

function TaskRows({ tasks }: { tasks: { id: string; title: string; due_at: string | null; incidents: { code: string } | null }[] }) {
  return (
    <div className="hub-rows" style={{ marginTop: 12 }}>
      {tasks.map((t) => {
        const late = t.due_at && new Date(t.due_at).getTime() < Date.now();
        return (
          <div key={t.id}>
            <span><b>{t.title}</b><small>{t.incidents?.code}{t.due_at ? ` · due ${kl.format(new Date(t.due_at))}` : ""}</small></span>
            <span className={`hub-status ${late ? "late" : "prog"}`}>{late ? "Overdue" : "Open"}</span>
          </div>
        );
      })}
    </div>
  );
}

