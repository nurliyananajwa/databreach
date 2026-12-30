import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage, titleFor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { BREACH_STEPS } from "@/lib/steps";
import PageHeader from "@/components/app/PageHeader";
import Icon from "@/components/app/hub/icons";
import ClockRing, { type RingTone } from "@/components/app/hub/ClockRing";
import Avatar from "@/components/app/Avatar";
import Pending from "@/components/app/hub/Pending";
import { deadlineRows } from "@/components/app/hub/ClockPanel";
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
import "./incident.css";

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
  const clockOf = (tone: RingTone, big: string, small: string) => ({ tone, used: Math.min(72, hoursUsed), big, small, label: `72-hour clock: ${big} ${small}`, title: "Deadlines", rows: deadlineRows(deadlines, now) });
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
  // Step 4 ends only when every notice the decision asks for is sent: the
  // Commissioner's and, when needed, the one to the people affected.
  const sentS = notices.some((n) => n.recipient === "data_subjects" && n.status === "sent");
  const peopleDue = current !== null && current.notify_subjects && !sentS;
  const noticeDone = current !== null && (sentC || !current.notify_commissioner) && !peopleDue;
  const peopleNext = peopleDue && (sentC || !current.notify_commissioner);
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
          : peopleNext ? `${sentC ? "The Commissioner has been told. " : ""}Draft the notice to the people affected in the Notices tab.`
          : "Draft the Commissioner notice in the Notices tab. The Manager approves it before it goes out.",
      }
    : me.role === "manager" ? {
        title: stepAt === 3 ? (peopleNext ? "Waiting on the notice to the people affected." : "Waiting on the Commissioner notice.") : `${officer} is on step ${stepAt + 1}.`,
        body: stepAt === 3 && !peopleNext ? "When it is drafted, it comes to you for approval. You will get an alert." : peopleNext ? `${sentC ? "The Commissioner has been told. " : ""}Nothing is needed from you for this notice.` : "Nothing is needed from you yet. You will be alerted when a notice needs your approval.",
      }
    : { title: `${officer} is on step ${stepAt + 1}.`, body: "If you remember more about what happened, add it to your report straight away." };
  const latest = (r: Recipient) => notices.filter((n) => n.recipient === r).at(-1) ?? null;
  const noticeSub = noticeSummary(notices, current, outOfDate);

  const tab = sp.tab === "history" || sp.tab === "notices" || sp.tab === "tasks" ? sp.tab : "response";
  const history = tab === "history";
  const runNumbers = [...new Set(runs.map((r) => r.run_no))];
  const tabs = [
    { href: `/incidents/${id}`, icon: "alert", title: "Response", sub: stepAt === -1 ? "All steps done" : `Step ${stepAt + 1} of 4`, current: tab === "response" },
    { href: `/incidents/${id}?tab=notices`, icon: "mail", title: "Notices", sub: noticeSub, current: tab === "notices", warn: Boolean(current?.notify_commissioner && !sentC && c72Left?.overdue) },
    { href: `/incidents/${id}?tab=tasks`, icon: "check", title: "Tasks", sub: tasks.length ? `${openTasks.length} open${lateTasks.length ? ` · ${lateTasks.length} overdue` : ""}` : "None yet", current: tab === "tasks", warn: lateTasks.length > 0 },
    { href: `/incidents/${id}?tab=history`, icon: "clock", title: "History", sub: `${decisions.length} decision${decisions.length === 1 ? "" : "s"}`, current: history, warn: false },
  ];

  const [description, containment] = (() => {
    const t = (textQ.data as { description: string | null; containment: string | null }[] | null)?.[0];
    return [t?.description ?? null, t?.containment ?? null];
  })();

  const updates = notices.filter((n) => n.recipient === "commissioner_update");
  const openUpdate = updates.find((n) => n.status !== "sent") ?? null;
  const f30 = find("followup_30d");
  // ---- who is involved, for the faces in the header
  const reporter = name(incident.reported_by);
  const taskPeople = [...new Set(openTasks.map((t) => t.assignee_name).filter((n): n is string => Boolean(n)))];
  // green means nothing left to send, so a notice still due keeps the block blue
  const statusTone = closed ? "calm" : clock.tone === "idle" || (peopleDue && clock.tone === "done") ? "run" : clock.tone;
  const action = next ? { href: `/incidents/${id}#${next.anchor}`, label: next.label }
    : canEdit && ((current?.notify_commissioner && !sentC) || peopleDue) && tab !== "notices" ? { href: `/incidents/${id}?tab=notices`, label: "Go to the notices" }
    : null;
  const metCount = rules.filter((r) => r.result === "met").length;
  const sensitiveCount = exposed.filter((e) => e.sensitive_snapshot).length;
  const rows = deadlineRows(deadlines, now);

  const noticesTab = (
    <>
      <section className="dash-panel ip-main" aria-labelledby="ntc-h">
        <div className="dash-ph"><div><h2 id="ntc-h">Notices</h2><p>{noticeSub || "What goes to the Commissioner and the people affected"}</p></div></div>
        <div className="ip-stack">
          {!current && (
            <p role="status" className="inc-warn"><Icon name="alert" className="size-4" />
              <span>{outOfDate ? "The decision is out of date." : "No decision yet."} {canEdit ? <>Record {decision ? "a new" : "the"} decision on the <Link href={`/incidents/${id}#decision`}>Response tab</Link> first.</> : "A current decision is needed before notices can be drafted."}</span>
            </p>
          )}
          {current && !current.notify_commissioner && !notices.length && (
            <section className="hub-card"><h3 className="inv-h"><Icon name="mail" />No notices needed</h3>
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
      </section>
      <div className="ip-side">
        <section className="dash-panel" aria-labelledby="who-h">
          <div className="dash-ph"><h2 id="who-h">Who approves</h2></div>
          <p className="ip-p">A Manager approves the Commissioner notice before it is sent; nobody approves a draft they wrote. With under 6 hours left it may go out without approval, with a reason. The notice to the people affected and extra information need no approval. The system never sends a notice itself.</p>
        </section>
        {notices.length > 0 && (
          <section className="dash-panel" aria-labelledby="log-h">
            <div className="dash-ph"><div><h2 id="log-h">Notice log</h2><p>Who drafted, approved and sent each notice</p></div></div>
            <ol className="ip-feed">
              {notices.flatMap((n) => [
                { at: n.created_at, text: `${NOTICE_NAME[n.recipient]} drafted`, by: n.created_by },
                ...(n.approved_at ? [{ at: n.approved_at, text: "Approved", by: n.approved_by }] : []),
                ...(n.sent_at ? [{ at: n.sent_at, text: `${NOTICE_NAME[n.recipient]} sent`, by: n.sent_by }] : []),
              ]).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6).map((e, i) => (
                <li key={i}><Avatar name={e.by ? name(e.by) : undefined} /><span><b>{e.text}</b><small>{name(e.by)} · {kl(e.at)}</small></span></li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </>
  );

  const decisionOk = Boolean(current);
  const tasksTab = (
    <>
      <section className="dash-panel ip-main" aria-labelledby="tsk-h">
        <div className="dash-ph"><div><h2 id="tsk-h">Tasks for this incident</h2>
          <p>{tasks.length ? <><b>{openTasks.length} open</b> · {tasks.length - openTasks.length} done{lateTasks.length ? ` · ${lateTasks.length} overdue` : ""}</> : "The follow-up work, each with one person"}</p></div></div>
        <div className="ip-stack">
          <section className="hub-card">
            {canEdit && <AddTask incidentId={id} people={people} />}
            <TaskList tasks={tasks} people={people} meId={me.id} canManage={canEdit} now={now} empty={canEdit ? "No tasks yet. Add the follow-up work above." : "No tasks yet."} />
            {canEdit && <p className="inv-note">The person given a task is told in their bell. Staff see only the tasks given to them, never the rest of the incident.</p>}
          </section>
        </div>
      </section>
      <div className="ip-side">
        <section className="dash-panel ip-close">
          <CloseCard incidentId={id} closed={closed} canClose={canEdit} checks={[
            { ok: decisionOk, text: decisionOk ? "A current decision is recorded" : "Record a current decision" },
            { ok: openTasks.length === 0, text: openTasks.length ? `${openTasks.length} task${openTasks.length === 1 ? " is" : "s are"} still open` : "Every task is done" },
            { ok: !deadlines.some((d) => d.status === "open"), text: deadlines.some((d) => d.status === "open") ? "Some deadlines are still open" : "Every deadline is met or not needed" },
          ]} />
        </section>
      </div>
    </>
  );

  const historyTab = (
    <>
      <section className="dash-panel ip-hist-a" aria-labelledby="h-dec">
        <div className="dash-ph"><div><h2 id="h-dec">Decisions</h2><p>Every decision is kept and cannot be edited. The newest one counts.</p></div></div>
        {decisions.length === 0 ? <p className="ip-p">No decision yet.</p> : (
          <ol className="ip-decisions">
            {decisions.map((d, n) => (
              <li key={d.id} className={n === 0 && !outOfDate ? "now" : undefined}>
                <Avatar name={name(d.decided_by)} />
                <div>
                  <b>{decisionText(d)}</b>
                  {n === 0 && <span className="inc-chip">{outOfDate ? "Newest, out of date" : "Current"}</span>}
                  <p>{d.reason}</p>
                  <small>{name(d.decided_by)} · {kl(d.decided_at)} · assessment {d.assessment_run} · suggested: {lowerFirst(decisionText({ notify_commissioner: d.suggested_commissioner, notify_subjects: d.suggested_subjects }))}</small>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
      <section className="dash-panel ip-hist-b" aria-labelledby="h-run">
        <div className="dash-ph"><div><h2 id="h-run">Assessments</h2><p>What each run found</p></div></div>
        {runNumbers.length === 0 ? <p className="ip-p">Not assessed yet.</p> : runNumbers.map((n) => {
          const first = runs.find((r) => r.run_no === n)!;
          return (
            <details key={n} className="ip-run" open={n === latestRun}>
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
    </>
  );

  const responseTab = (
    <>
      <section className="dash-panel ip-main" aria-labelledby="rsp-h">
        <div className="dash-ph"><div><h2 id="rsp-h">Response</h2><p>{closed ? "This incident is closed. The record stays as it was." : "Work through the steps in order. Each one unlocks the next."}</p></div></div>
        <div className="ip-stack">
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
          {details?.get(id) && <RegisterCard incidentId={id} canEdit={lead} details={details.get(id)!} early={!current} />}
        </div>
      </section>
      <div className="ip-side">
        <section className="dash-panel ip-figs" aria-label="Figures">
          <div className="dash-tile">
            <span className="dash-tile-h"><Icon name="users" />People affected</span>
            {incident.individuals_affected !== null
              ? <><b className="dash-num">{incident.individuals_affected.toLocaleString("en-MY")}</b><span className="dash-tile-s">best estimate</span></>
              : <span className="ip-none">Not confirmed yet</span>}
          </div>
          <div className="dash-tile">
            <span className="dash-tile-h"><Icon name="db" />Fields exposed</span>
            {exposed.length ? <>
              <b className="dash-num">{exposed.length}</b><span className="dash-tile-s">{sensitiveCount} sensitive · from {linked.length} data {linked.length === 1 ? "set" : "sets"}</span>
              <span className="dash-meter" aria-hidden="true"><i style={{ width: `${(sensitiveCount / exposed.length) * 100}%` }} className="ip-sens" /></span>
            </> : <span className="ip-none">{linked.length ? `${linked.length} data ${linked.length === 1 ? "set" : "sets"} linked, no fields ticked` : "No data set linked"}</span>}
          </div>
          <div className="dash-tile">
            <span className="dash-tile-h"><Icon name="list" />Harm rules met</span>
            {latestRun ? <>
              <b className="dash-num">{metCount}<small> of {rules.length}</small></b>
              <ul className="ip-squares" aria-label={rules.map((r) => `${CRITERIA[r.code]}: ${RESULT_LABEL[r.result] ?? r.result}`).join(", ")}>
                {rules.map((r) => <li key={r.code} className={r.result === "met" ? "met" : r.result === "needs_judgement" ? "ask" : undefined} title={CRITERIA[r.code]} />)}
              </ul>
            </> : <span className="ip-none">Not assessed yet</span>}
          </div>
        </section>
        <section className="dash-panel" aria-labelledby="rep-h">
          <div className="dash-ph"><h2 id="rep-h">The report</h2></div>
          <dl className="ip-dl">
            <div><dt>Incident type</dt><dd>{canEdit
              ? <TypeForm incidentId={id} type={incident.incident_type as IncidentType} />
              : TYPE_LABEL[incident.incident_type as IncidentType]}</dd></div>
            <div><dt>Business became aware</dt><dd><AwareForm incidentId={id} awareAt={incident.aware_at} reportedAt={incident.reported_at}
              shown={kl(incident.aware_at)} reason={incident.aware_change_reason} canChange={canEdit && decisions.length === 0} /></dd></div>
            <div><dt>What happened</dt><dd className="inc-text">{description ?? "Not recorded"}</dd></div>
            {containment && <div><dt>Containment</dt><dd className="inc-text">{containment}</dd></div>}
          </dl>
        </section>
      </div>
    </>
  );

  return (
    <main id="main" className="dash ip">
      {/* 1  What this incident is, who is on it, and where it stands */}
      <section className="dash-panel ip-hero" aria-labelledby="ip-h">
        <div className="ip-top">
          <Link href="/incidents" className="dash-pill sm ip-back"><Icon name="chev" />All incidents</Link>
          <span className="ip-code">{incident.code}</span>
          <span className={`ip-status ${statusTone}`}>{STATUS_LABEL[incident.status] ?? incident.status}</span>
          <span className="ip-kind"><Icon name="alert" />{TYPE_LABEL[incident.incident_type as IncidentType]}</span>
        </div>
        <h1 id="ip-h">{incident.title}</h1>
        <ul className="ip-people">
          <li><Avatar name={incident.reported_by ? reporter : undefined} /><span><small>Reported by</small><b>{reporter}</b><small>{kl(incident.reported_at)}</small></span></li>
          {decision && <li><Avatar name={name(decision.decided_by)} /><span><small>Decided by</small><b>{name(decision.decided_by)}</b><small>{decisionText(decision)}</small></span></li>}
          {taskPeople.length > 0 && <li><span className="dash-stack">{taskPeople.slice(0, 3).map((n) => <Avatar key={n} name={n} />)}</span><span><small>Open tasks with</small><b>{taskPeople.length === 1 ? taskPeople[0] : `${taskPeople.length} people`}</b><small>{openTasks.length} open{lateTasks.length ? `, ${lateTasks.length} overdue` : ""}</small></span></li>}
        </ul>
        {/* The one strong block of the page, as on Home: what to do next,
            the four steps as a track, and the button. Its colour is the
            clock's: blue running, amber under 24 hours, rose late. */}
        <div className={`ip-go ${closed || stepAt === -1 ? "calm" : statusTone}`}>
          <div className="ip-go-what">
            <small>{closed ? "Closed" : stepAt === -1 ? "All four steps done" : `What to do next · Step ${stepAt + 1} of 4`}</small>
            <p><b>{closed ? "Nothing more to do." : guide.title}</b> {closed ? "The register keeps this record for two years." : guide.body}</p>
            {!closed && (
              <ol className="ip-track" aria-label="Where this incident is">
                {steps.map((st, n) => (
                  <li key={st.label} className={st.done ? "done" : n === stepAt ? "now" : undefined} aria-current={n === stepAt ? "step" : undefined}>
                    <i aria-hidden="true" />{BREACH_STEPS[n].short}<span className="sr">: {st.label}{st.done ? " (done)" : n === stepAt ? (canEdit ? " (your turn)" : " (in progress)") : " (waiting)"}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
          {action && <Link href={action.href} className="ip-go-cta">{action.label}<Icon name="chev" /><Pending /></Link>}
        </div>
      </section>

      {/* 2  The clock and the three deadlines */}
      <section className="dash-panel ip-clock obs-deadline" aria-labelledby="ipc-h">
        <div className="dash-ph"><h2 id="ipc-h">Deadlines</h2></div>
        <div className="ip-clock-top">
          <ClockRing tone={clock.tone} used={clock.used} big={clock.big} small={clock.small} label={clock.label} size={128} />
          <p className="sub">{c72Left ? (c72Left.overdue ? <><b>{incident.code}</b>The Commissioner notice is late. Send it as soon as possible.</> : <><b>{incident.code}</b>The Commissioner must hear within 72 hours of the business becoming aware.</>)
            : closed ? <>This incident is closed.</> : c72?.status === "met" ? <>The Commissioner was told in time.</> : c72?.status === "missed" ? <>The Commissioner was told after the 72 hours.</> : c72?.status === "not_required" ? <>The decision says no notice is needed.</> : <>No 72-hour clock is running.</>}</p>
        </div>
        <dl className="dash-dl">
          {rows.map((r) => (
            <div key={r.key}><dt><span>{r.span}</span>{r.name}</dt><dd><b className={r.tone ?? ""}>{r.state}</b>{r.line && <small>{r.line}</small>}</dd></div>
          ))}
        </dl>
      </section>

      {/* 3  The views of this incident */}
      <nav className="ip-tabs" aria-label="Views of this incident">
        {tabs.map((t) => (
          <Link key={t.href} href={t.href} aria-current={t.current ? "page" : undefined} className={t.warn ? "warn" : undefined}>
            <Icon name={t.icon as "alert"} /><span><b>{t.title}</b><small>{t.sub}</small></span>
          </Link>
        ))}
      </nav>

      {tab === "notices" ? noticesTab : tab === "tasks" ? tasksTab : history ? historyTab : responseTab}
    </main>
  );
}
