import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage, titleFor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { BREACH_STEPS } from "@/lib/steps";
import PageHeader from "@/components/app/PageHeader";
import type { Tab } from "@/components/app/PageTabs";
import Icon from "@/components/app/hub/icons";
import type { RingTone } from "@/components/app/hub/ClockRing";
import {
  CRITERIA, CRITERION_ORDER, RESULT_LABEL, STATUS_LABEL, TYPE_LABEL,
  decisionText, isOutOfDate, klDateTime, lowerFirst, timeLeft,
  type CriterionCode, type Deadline, type Decision, type IncidentType,
} from "@/lib/incidents";
import { ROLE_LABEL, type Role } from "@/lib/roles";
import { NOTICE_NAME, noticeSummary, type Notice, type Recipient } from "@/lib/notices";
import { AssessmentCard, AwareForm, DecisionCard, ExposureCard, RegisterCard, TypeForm, type LinkedSet, type Rule } from "./forms";
import { readDetails } from "@/lib/register";
import NoticeCard, { NothingMore, type NoticeView } from "../NoticeCard";
import { AddTask, CloseCard, TaskList, type Task } from "../TaskList";

export const generateMetadata = titleFor("/incidents", "Incident");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const kl = (iso: string) => klDateTime.format(new Date(iso));

type Run = { run_no: number; criterion_id: string; result: string; input_used: { answer?: boolean; reason?: string } | null; reason: string; assessed_by: string | null; assessed_at: string };
type FullDecision = Decision & { id: string; suggested_commissioner: boolean; suggested_subjects: boolean; reason: string; decided_by: string; decided_at: string };

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  if (!UUID.test(id)) notFound();

  // Everything is fetched together with the sign-in check.
  const db = await createClient();
  const [me, detailsQ, results] = await Promise.all([requirePage("/incidents"), db.rpc("register_details", { p_incident: id }), Promise.all([
    db.from("incidents").select("id, code, title, status, incident_type, individuals_affected, reported_by, reported_at, aware_at, aware_change_reason, needs_reassessment, followup_done_at").eq("id", id).maybeSingle(),
    db.from("incident_data_sets").select("data_set_id").eq("incident_id", id),
    db.from("data_sets").select("id, code, name, status").order("code"),
    db.from("data_fields").select("id, data_set_id, field_name, category, is_sensitive").order("field_name"),
    db.from("exposed_fields").select("data_field_id, field_name_snapshot, category_snapshot, sensitive_snapshot").eq("incident_id", id).order("field_name_snapshot"),
    db.from("criteria").select("id, code"),
    db.from("assessments").select("run_no, criterion_id, result, input_used, reason, assessed_by, assessed_at").eq("incident_id", id).order("run_no", { ascending: false }),
    db.from("decisions").select("id, assessment_run, suggested_commissioner, suggested_subjects, notify_commissioner, notify_subjects, reason, decided_by, decided_at").eq("incident_id", id).order("decided_at", { ascending: false }),
    db.from("deadlines").select("type, due_at, provisional, met_at, status").eq("incident_id", id),
    db.rpc("suggested_decision", { p_incident: id }),
    db.rpc("get_incident_text", { p_incident: id }),
    db.from("profiles").select("id, full_name, role, is_active").order("full_name"),
    db.rpc("list_notices", { p_incident: id }),
    db.rpc("list_tasks"),
  ])]);
  const [incidentQ, linksQ, setsQ, fieldsQ, exposedQ, criteriaQ, runsQ, decisionsQ, deadlinesQ, suggestionQ, textQ, peopleQ, noticesQ, tasksQ] = results;
  const incident = incidentQ.data;
  if (!incident && !incidentQ.error) notFound(); // also what RLS gives another organisation
  // Half a page would be worse than none: "no exposed fields" must never mean "the request failed".
  const { details, failed } = readDetails(detailsQ);
  if (!incident || failed || results.some((r) => r.error)) {
    return (
      <>
        <PageHeader title="Incident" />
        <main id="main" className="hub-main">
          <p role="alert" className="hub-card">This incident could not be loaded. Please refresh the page.</p>
          <Link href="/incidents" className="hub-back">← All incidents</Link>
        </main>
      </>
    );
  }
  const who = new Map((peopleQ.data ?? []).map((p) => [p.id as string, p.full_name as string]));
  const name = (u: string | null) => (u ? who.get(u) ?? "A former user" : "System");
  const lead = me.role === "dp_lead";
  const closed = incident.status === "closed";
  const canEdit = lead && !closed;

  // ---- exposure
  const linkedIds = new Set((linksQ.data ?? []).map((l) => l.data_set_id as string));
  const sets = setsQ.data ?? [];
  const linked: LinkedSet[] = sets.filter((s) => linkedIds.has(s.id)).map((s) => ({
    id: s.id, code: s.code, name: s.name,
    fields: (fieldsQ.data ?? []).filter((f) => f.data_set_id === s.id).map((f) => ({ id: f.id, name: f.field_name, category: f.category, sensitive: f.is_sensitive })),
  }));
  const linkable = sets.filter((s) => !linkedIds.has(s.id) && s.status === "active").map((s) => ({ id: s.id, name: `${s.code} ${s.name}` }));
  const exposed = exposedQ.data ?? [];
  const listed = new Set(linked.flatMap((s) => s.fields.map((f) => f.id)));
  const savedIds = exposed.map((e) => e.data_field_id as string | null).filter((f): f is string => Boolean(f && listed.has(f)));
  const gone = exposed.filter((e) => !e.data_field_id || !listed.has(e.data_field_id)).map((e) => e.field_name_snapshot as string);
  const confirmed = exposed.length > 0 && incident.individuals_affected !== null;

  // ---- assessment
  const codeOf = new Map((criteriaQ.data ?? []).map((c) => [c.id as string, c.code as CriterionCode]));
  const runs = (runsQ.data ?? []) as Run[];
  const latestRun = runs[0]?.run_no ?? 0;
  const rulesOf = (run: number): Rule[] => runs
    .filter((r) => r.run_no === run && codeOf.has(r.criterion_id))
    .map((r) => ({
      code: codeOf.get(r.criterion_id)!, result: r.result, reason: r.reason,
      answer: typeof r.input_used?.answer === "boolean" ? r.input_used.answer : undefined,
    }))
    .sort((a, b) => CRITERION_ORDER.indexOf(a.code) - CRITERION_ORDER.indexOf(b.code));
  const rules = latestRun ? rulesOf(latestRun) : [];
  const stale = incident.needs_reassessment as boolean;

  // ---- decision
  const decisions = (decisionsQ.data ?? []) as FullDecision[];
  const decision = decisions[0];
  const outOfDate = !closed && isOutOfDate(decision, latestRun, stale);
  const s = (suggestionQ.data as { assessment_run: number; notify_commissioner: boolean; notify_subjects: boolean; pending_judgements: number }[] | null)?.[0];
  const ready = Boolean(s) && !stale && s!.pending_judgements === 0 && confirmed;
  const met = rules.filter((r) => r.result === "met").map((r) => CRITERIA[r.code].toLowerCase());

  // ---- deadlines and header
  const now = Date.now();
  const deadlines = (deadlinesQ.data ?? []) as Deadline[];
  const find = (t: Deadline["type"]) => deadlines.find((d) => d.type === t);
  const c72 = find("commissioner_72h");
  const c72Left = c72?.status === "open" && !closed ? timeLeft(c72.due_at, now) : null;
  const hoursUsed = Math.max(0, (now - new Date(incident.aware_at).getTime()) / 3.6e6);
  const lateH = c72Left?.overdue ? (now - new Date(c72!.due_at).getTime()) / 3.6e6 : 0;
  const leftH = c72Left && !c72Left.overdue ? (new Date(c72!.due_at).getTime() - now) / 3.6e6 : 0;
  const clockOf = (tone: RingTone, big: string, small: string) => ({ tone, used: Math.min(72, hoursUsed), big, small, label: `72-hour clock: ${big} ${small}` });
  const clock = c72Left
    ? c72Left.overdue
      ? clockOf("late", lateH >= 24 ? `${Math.floor(lateH / 24)} ${lateH < 48 ? "day" : "days"}` : `${Math.max(1, Math.floor(lateH))} h`, "overdue")
      : clockOf(leftH < 24 ? "warn" : "run", `${Math.max(1, Math.floor(leftH))} h`, "left of 72")
    : closed ? clockOf("idle", "Closed", "no clock running")
    : outOfDate ? clockOf("warn", "Check", "the decision")
    : c72?.status === "met" ? clockOf("done", "Sent", "in time")
    : c72?.status === "missed" ? clockOf("late", "Sent", "late")
    : c72?.status === "not_required" ? clockOf("idle", "Not needed", "no notice")
    : clockOf("idle", "No clock", "not started");

  const next = !canEdit ? null
    : !confirmed ? { anchor: "exposed", label: "Confirm what was exposed" }
    : !latestRun || stale || (s?.pending_judgements ?? 0) > 0 ? { anchor: "assessment", label: stale && latestRun ? "Assess again" : "Run the assessment" }
    : !decision || outOfDate ? { anchor: "decision", label: decision ? "Record a new decision" : "Record the decision" }
    : null;
  // (the Notices tab is pointed to below, once the notices are known)

  // ---- notices and tasks (Sprint 4)
  const notices = (noticesQ.data ?? []) as Notice[];
  const tasks = ((tasksQ.data ?? []) as Task[]).filter((t) => t.incident_id === id);
  const openTasks = tasks.filter((t) => !t.completed_at);
  const lateTasks = openTasks.filter((t) => t.due_at && new Date(t.due_at).getTime() < now);
  const current = decision && !outOfDate ? decision : null;
  const sentC = notices.some((n) => n.recipient === "commissioner" && n.status === "sent");
  const people = (peopleQ.data ?? []).filter((p) => p.is_active).map((p) => ({ id: p.id as string, name: p.full_name as string, role: ROLE_LABEL[p.role as Role] }));
  const names = Object.fromEntries(who);
  const view = (recipient: Recipient, notice: Notice | null, needed: boolean): NoticeView => ({
    recipient, notice, incidentId: id, role: me.role === "manager" ? "manager" : "dp_lead", canEdit,
    canStart: needed && !notice, awareAt: incident.aware_at, names, now,
    note: notice && !needed && notice.status !== "sent" ? "Not needed by the current decision. It stays here for the record." : undefined,
  });
  // The four steps of every breach, and what happens next, for whoever is looking.
  const noticeDone = sentC || (current !== null && !current.notify_commissioner);
  const steps = [
    { label: BREACH_STEPS[0].label, done: confirmed },
    { label: BREACH_STEPS[1].label, done: Boolean(latestRun) && !stale && (s?.pending_judgements ?? 0) === 0 },
    { label: BREACH_STEPS[2].label, done: current !== null },
    { label: BREACH_STEPS[3].label, done: noticeDone },
  ];
  const stepAt = steps.findIndex((st) => !st.done);
  const officer = "The Compliance Officer";
  const guide = stepAt === -1 ? { title: "All steps done.", body: openTasks.length ? `${openTasks.length} follow-up ${openTasks.length === 1 ? "task is" : "tasks are"} still open.` : "The Compliance Officer can close the incident once the follow-up is finished." }
    : canEdit ? {
        title: `Next: ${next?.label ?? (stepAt === 3 ? "Send the notices" : steps[stepAt].label)}.`,
        body: stepAt === 0 ? "Pick the data sets involved and how many people are affected."
          : stepAt === 1 ? "Answer the harm questions. The system suggests whether to notify."
          : stepAt === 2 ? "Agree or disagree with the suggestion, and say why."
          : "Draft the Commissioner notice in the Notices tab. The Manager approves it before it goes out.",
      }
    : me.role === "manager" ? {
        title: stepAt === 3 ? "Waiting on the Commissioner notice." : `${officer} is on step ${stepAt + 1}.`,
        body: stepAt === 3 ? "When it is drafted, it comes to you for approval. You will get an alert." : "Nothing is needed from you yet. You will be alerted when a notice needs your approval.",
      }
    : { title: `${officer} is on step ${stepAt + 1}.`, body: "If you remember more about what happened, add it to your report straight away." };
  const latest = (r: Recipient) => notices.filter((n) => n.recipient === r).at(-1) ?? null;
  const noticeSub = noticeSummary(notices, current, outOfDate);

  const tab = sp.tab === "history" || sp.tab === "notices" || sp.tab === "tasks" ? sp.tab : "response";
  const history = tab === "history";
  const runNumbers = [...new Set(runs.map((r) => r.run_no))];
  const tabs: Tab[] = [
    { href: `/incidents/${id}`, icon: "alert", title: "Response", sub: STATUS_LABEL[incident.status] ?? incident.status, current: tab === "response" },
    { href: `/incidents/${id}?tab=notices`, icon: "mail", title: "Notices", sub: noticeSub, current: tab === "notices",
      warn: Boolean(current?.notify_commissioner && !sentC && c72Left?.overdue) },
    { href: `/incidents/${id}?tab=tasks`, icon: "check", title: "Tasks", sub: tasks.length ? `${openTasks.length} open${lateTasks.length ? ` · ${lateTasks.length} overdue` : ""}` : "None yet", current: tab === "tasks", warn: lateTasks.length > 0 },
    { href: `/incidents/${id}?tab=history`, icon: "clock", title: "History", sub: `${decisions.length} decision${decisions.length === 1 ? "" : "s"}`, current: history },
  ];

  const [description, containment] = (() => {
    const t = (textQ.data as { description: string | null; containment: string | null }[] | null)?.[0];
    return [t?.description ?? null, t?.containment ?? null];
  })();

  const deadlineRow = (title: string, d: Deadline | undefined, waiting: string) => {
    let line: React.ReactNode = <span className="inv-muted">Not set</span>;
    if (d?.status === "not_required") line = <span className="inv-muted">Not required</span>;
    else if (d?.status === "met") line = <span className="inc-good">Done {kl(d.met_at!)}</span>;
    else if (d?.status === "missed") line = <span className="inc-hot">Done late, {kl(d.met_at!)}</span>;
    else if (d?.provisional) line = <span className="inv-muted">{waiting}</span>;
    else if (d && closed) line = <span className="inv-muted">Was due {kl(d.due_at)}</span>;
    else if (d) {
      const left = timeLeft(d.due_at, now);
      line = left.overdue ? <span className="inc-hot">Was due {kl(d.due_at)}</span> : <>Due {kl(d.due_at)} <b>· {left.text}</b></>;
    }
    return <div><dt>{title}</dt><dd>{line}</dd></div>;
  };

  const deadlinesCard = (
    <section className="hub-card" aria-labelledby="dl-h">
      <h2 id="dl-h" className="inv-h"><Icon name="clock" />Deadlines</h2>
      <dl className="inc-dl">
        {deadlineRow("Commissioner, 72 hours", c72, "Not started")}
        {deadlineRow("People affected, 7 days", find("subjects_7d"), "Starts after the Commissioner notice is recorded as sent.")}
        {deadlineRow("Extra information, 30 days", find("followup_30d"), "Starts after the Commissioner notice is recorded as sent.")}
      </dl>
    </section>
  );

  const updates = notices.filter((n) => n.recipient === "commissioner_update");
  const openUpdate = updates.find((n) => n.status !== "sent") ?? null;
  const f30 = find("followup_30d");
  const noticesTab = (
    <div className="inv-detail">
      <div className="inv-main">
        {!current && (
          <p role="status" className="inc-warn"><Icon name="alert" className="size-4" />
            <span>{outOfDate ? "The decision is out of date." : "No decision yet."} {canEdit ? <>Record {decision ? "a new" : "the"} decision on the <Link href={`/incidents/${id}#decision`}>Response tab</Link> first.</> : "A current decision is needed before notices can be drafted."}</span>
          </p>
        )}
        {current && !current.notify_commissioner && !notices.length && (
          <section className="hub-card"><h2 className="inv-h"><Icon name="mail" />No notices needed</h2>
            <p className="inv-sub">The decision is to record this breach in the register only. Nothing is sent.</p></section>
        )}
        {(current?.notify_commissioner || latest("commissioner")) && <NoticeCard {...view("commissioner", latest("commissioner"), Boolean(current?.notify_commissioner))} />}
        {(current?.notify_subjects || latest("data_subjects")) && <NoticeCard {...view("data_subjects", latest("data_subjects"), Boolean(current?.notify_subjects))} />}
        {updates.filter((n) => n.status === "sent").map((n) => <NoticeCard key={n.id} {...view("commissioner_update", n, true)} />)}
        {sentC && current?.notify_commissioner && (openUpdate || (!incident.followup_done_at && f30?.status === "open")) && (
          <NoticeCard {...view("commissioner_update", openUpdate, true)} />
        )}
        {canEdit && sentC && current?.notify_commissioner && !openUpdate && f30?.status === "open" && <NothingMore incidentId={id} />}
      </div>
      <aside className="inv-side inc-side">
        {deadlinesCard}
        <section className="hub-card" aria-labelledby="who-h">
          <h2 id="who-h" className="inv-h"><Icon name="stamp" />Who approves</h2>
          <p className="inv-sub">A Manager approves the Commissioner notice before it is sent; nobody approves a draft they wrote. With under 6 hours left it may go out without approval, with a reason. The notice to the people affected and extra information need no approval. The system never sends a notice itself.</p>
          {notices.length > 0 && (
            <ol className="inc-log">
              {notices.flatMap((n) => [
                { at: n.created_at, text: `${NOTICE_NAME[n.recipient]} drafted`, by: n.created_by },
                ...(n.approved_at ? [{ at: n.approved_at, text: "Approved", by: n.approved_by }] : []),
                ...(n.sent_at ? [{ at: n.sent_at, text: `${NOTICE_NAME[n.recipient]} sent`, by: n.sent_by }] : []),
              ]).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6).map((e, i) => (
                <li key={i}><b>{e.text}</b><small>{name(e.by)} · {kl(e.at)}</small></li>
              ))}
            </ol>
          )}
        </section>
      </aside>
    </div>
  );

  const decisionOk = Boolean(current);
  const tasksTab = (
    <div className="inv-detail">
      <div className="inv-main">
        <section className="hub-card" aria-labelledby="tsk-h">
          <h2 id="tsk-h" className="inv-h"><Icon name="check" />Tasks for this incident{tasks.length > 0 && <span className="inc-chip">{openTasks.length} open · {tasks.length - openTasks.length} done</span>}</h2>
          {canEdit && <AddTask incidentId={id} people={people} />}
          <TaskList tasks={tasks} people={people} meId={me.id} canManage={canEdit} now={now} empty={canEdit ? "No tasks yet. Add the follow-up work above." : "No tasks yet."} />
          {canEdit && <p className="inv-note">The person given a task is told in their bell. Staff see only the tasks given to them, never the rest of the incident.</p>}
        </section>
      </div>
      <aside className="inv-side inc-side">
        <CloseCard incidentId={id} closed={closed} canClose={canEdit} checks={[
          { ok: decisionOk, text: decisionOk ? "A current decision is recorded" : "Record a current decision" },
          { ok: openTasks.length === 0, text: openTasks.length ? `${openTasks.length} task${openTasks.length === 1 ? " is" : "s are"} still open` : "Every task is done" },
          { ok: !deadlines.some((d) => d.status === "open"), text: deadlines.some((d) => d.status === "open") ? "Some deadlines are still open" : "Every deadline is met or not needed" },
        ]} />
        {deadlinesCard}
      </aside>
    </div>
  );

  return (
    <>
      <PageHeader
        tabs={tabs}
        eyebrow={<><Link href="/incidents" className="inc-crumb">All incidents</Link> / {incident.code}</>}
        title={incident.title}
        meta={<>
          <span><b>{STATUS_LABEL[incident.status] ?? incident.status}</b></span>
          {incident.individuals_affected !== null && <span>{incident.individuals_affected.toLocaleString("en-MY")} {incident.individuals_affected === 1 ? "person" : "people"} affected</span>}
          {outOfDate && <span className="warn">Decision out of date</span>}
          {decision && !outOfDate && <span>{decisionText(decision)}</span>}
        </>}
        action={next ? { href: `/incidents/${id}#${next.anchor}`, label: next.label }
          : canEdit && current?.notify_commissioner && !sentC && tab !== "notices" ? { href: `/incidents/${id}?tab=notices`, label: "Go to the notices" }
          : undefined}
        clock={clock}
      />
      <main id="main" className="hub-main">
        {tab === "notices" ? noticesTab : tab === "tasks" ? tasksTab : history ? (
          <div className="inc-history">
            <section className="hub-card" aria-labelledby="h-dec">
              <h2 id="h-dec" className="inv-h"><Icon name="stamp" />Decisions</h2>
              <p className="inv-sub">Every decision is kept and cannot be edited. The newest one counts.</p>
              {decisions.length === 0 ? <p className="inv-sub">No decision yet.</p> : (
                <ol className="inc-log">
                  {decisions.map((d, n) => (
                    <li key={d.id}>
                      <b>{decisionText(d)}</b>
                      {n === 0 && <span className="inc-chip">{outOfDate ? "Newest, out of date" : "Current"}</span>}
                      <p>{d.reason}</p>
                      <small>{name(d.decided_by)} · {kl(d.decided_at)} · assessment {d.assessment_run} · suggested: {lowerFirst(decisionText({ notify_commissioner: d.suggested_commissioner, notify_subjects: d.suggested_subjects }))}</small>
                    </li>
                  ))}
                </ol>
              )}
            </section>
            <section className="hub-card" aria-labelledby="h-run">
              <h2 id="h-run" className="inv-h"><Icon name="list" />Assessments</h2>
              <p className="inv-sub">What each run found.</p>
              {runNumbers.length === 0 ? <p className="inv-sub">Not assessed yet.</p> : runNumbers.map((n) => {
                const first = runs.find((r) => r.run_no === n)!;
                return (
                  <details key={n} className="inc-run" open={n === latestRun}>
                    <summary><b>Assessment {n}</b> <small>{kl(first.assessed_at)} · {rulesOf(n).filter((r) => r.result === "met").length} met</small></summary>
                    <ul className="inc-rules">
                      {rulesOf(n).map((r) => (
                        <li key={r.code}>
                          <span><b>{CRITERIA[r.code]}</b><small>{r.reason}</small></span>
                          <span className={`inc-chip${r.result === "met" ? " hot" : ""}`}>{RESULT_LABEL[r.result] ?? r.result}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                );
              })}
            </section>
          </div>
        ) : (
          <>
          <div className="inv-detail">
            <div className="inv-main inc-main">
              {!closed && (
                <section className="hub-card inc-guide" aria-label="Where this incident is">
                  <ol className="inc-steps">
                    {steps.map((st, n) => (
                      <li key={st.label} className={st.done ? "done" : n === stepAt ? "now" : undefined} aria-current={n === stepAt ? "step" : undefined}>
                        <span className="inc-step-n">{st.done ? <Icon name="check" className="size-3" /> : n + 1}</span>{st.label}
                      </li>
                    ))}
                  </ol>
                  <p className="inc-guide-next"><b>{guide.title}</b> {guide.body}</p>
                  {deadlines.length > 0 && (
                    <dl className="inc-dls" aria-label="Deadlines">
                      {([["commissioner_72h", "Commissioner", "72 hours"], ["subjects_7d", "People affected", "7 days"], ["followup_30d", "Further information", "30 days"]] as const).map(([t, who, span]) => {
                        const dl = find(t);
                        const left = dl?.status === "open" && !dl.provisional ? timeLeft(dl.due_at, now) : null;
                        const state = !dl ? { t: "Not set", c: "" } : dl.status === "not_required" ? { t: "Not required", c: "" }
                          : dl.status === "met" ? { t: "Done", c: "ok" } : dl.status === "missed" ? { t: "Done late", c: "late" }
                          : dl.provisional ? { t: "Not started", c: "" } : left!.overdue ? { t: t === "commissioner_72h" ? "Overdue" : left!.text, c: "late" }
                          : { t: t === "commissioner_72h" ? "Running" : left!.text, c: new Date(dl.due_at).getTime() - now < 864e5 ? "warn" : "run" };
                        const line = !dl ? "" : dl.status === "met" ? `Sent ${kl(dl.met_at!)}` : dl.status === "missed" ? `Sent ${kl(dl.met_at!)}`
                          : dl.status === "not_required" ? "The decision says no notice" : dl.provisional ? "Starts when the Commissioner notice is sent"
                          : `${left!.overdue ? "Was due" : "Due"} ${kl(dl.due_at)}`;
                        return <div key={t} className={state.c}><dt>{who} <small>{span}</small></dt><dd><b>{state.t}</b><small>{line}</small></dd></div>;
                      })}
                    </dl>
                  )}
                </section>
              )}
              {outOfDate && (
                <p role="status" className="inc-warn">
                  <Icon name="alert" className="size-4" />
                  <span>The facts or the assessment changed after the last decision. {canEdit ? "Record a new decision." : "A new decision is needed."} Until then all deadlines are back on, counted from when the business became aware.</span>
                </p>
              )}
              <ExposureCard incidentId={id} canEdit={canEdit} linked={linked} linkable={linkable} saved={savedIds}
                gone={gone} people={incident.individuals_affected} confirmed={confirmed}
                exposed={exposed.map((e) => ({ name: e.field_name_snapshot, category: e.category_snapshot, sensitive: e.sensitive_snapshot }))} />
              <AssessmentCard incidentId={id} canEdit={canEdit} confirmed={confirmed} run={latestRun} stale={stale} rules={rules} />
              <DecisionCard incidentId={id} canEdit={canEdit} ready={ready} run={latestRun} outOfDate={outOfDate}
                suggestion={ready ? { commissioner: s!.notify_commissioner, subjects: s!.notify_subjects, because: met,
                  idOnly: rules.some((r) => r.code === "IDENTITY_FRAUD" && r.result === "not_met" && r.reason.startsWith("An ID number was exposed")) } : null}
                current={decision ? {
                  id: decision.id, text: decisionText(decision), commissioner: decision.notify_commissioner, subjects: decision.notify_subjects,
                  reason: decision.reason, by: name(decision.decided_by), at: kl(decision.decided_at),
                } : null} />
              {/* Also open after closing: the register is kept for 2 years and must be complete. */}
              {details?.get(id) && <RegisterCard incidentId={id} canEdit={lead} details={details.get(id)!} />}
            </div>
            <aside className="inv-side inc-side">
              {(closed || deadlines.length === 0) && deadlinesCard}
              <section className="hub-card" aria-labelledby="rep-h">
                <h2 id="rep-h" className="inv-h"><Icon name="inbox" />The report</h2>
                <dl className="inc-dl">
                  <div><dt>Incident type</dt><dd>{canEdit
                    ? <TypeForm incidentId={id} type={incident.incident_type as IncidentType} />
                    : TYPE_LABEL[incident.incident_type as IncidentType]}</dd></div>
                  <div><dt>Reported by</dt><dd>{name(incident.reported_by)} · {kl(incident.reported_at)}</dd></div>
                  <div><dt>Business became aware</dt><dd><AwareForm incidentId={id} awareAt={incident.aware_at} reportedAt={incident.reported_at}
                    shown={kl(incident.aware_at)} reason={incident.aware_change_reason} canChange={canEdit && decisions.length === 0} /></dd></div>
                  <div><dt>What happened</dt><dd className="inc-text">{description ?? "Not recorded"}</dd></div>
                  {containment && <div><dt>Containment</dt><dd className="inc-text">{containment}</dd></div>}
                </dl>
              </section>
            </aside>
          </div>
          </>
        )}
      </main>
    </>
  );
}
