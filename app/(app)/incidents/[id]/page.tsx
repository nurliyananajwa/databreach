import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage, titleFor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/app/PageHeader";
import type { Tab } from "@/components/app/PageTabs";
import Icon from "@/components/app/hub/icons";
import {
  CRITERIA, CRITERION_ORDER, RESULT_LABEL, STATUS_LABEL, TYPE_LABEL,
  decisionText, isOutOfDate, klDateTime, lowerFirst, timeLeft,
  type CriterionCode, type Deadline, type Decision, type IncidentType,
} from "@/lib/incidents";
import { AssessmentCard, DecisionCard, ExposureCard, TypeForm, type LinkedSet, type Rule } from "./forms";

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
  const [me, results] = await Promise.all([requirePage("/incidents"), Promise.all([
    db.from("incidents").select("id, code, title, status, incident_type, individuals_affected, reported_by, reported_at, aware_at, needs_reassessment").eq("id", id).maybeSingle(),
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
    db.from("profiles").select("id, full_name"),
  ])]);
  const [incidentQ, linksQ, setsQ, fieldsQ, exposedQ, criteriaQ, runsQ, decisionsQ, deadlinesQ, suggestionQ, textQ, peopleQ] = results;
  const incident = incidentQ.data;
  if (!incident && !incidentQ.error) notFound(); // also what RLS gives another organisation
  // Half a page would be worse than none: "no exposed fields" must never mean "the request failed".
  if (!incident || results.some((r) => r.error)) {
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
  const ring = c72Left ? Math.min(72, hoursUsed) : null;
  const ringLabel = c72Left ? (c72Left.overdue ? "time is up" : undefined)
    : closed ? "Closed"
    : outOfDate ? "Check the decision"
    : c72?.status === "met" ? "Notified in time"
    : c72?.status === "missed" ? "Notified late"
    : c72?.status === "not_required" ? "Not required" : "No clock";

  const next = !canEdit ? null
    : !confirmed ? { anchor: "exposed", label: "Confirm what was exposed" }
    : !latestRun || stale || (s?.pending_judgements ?? 0) > 0 ? { anchor: "assessment", label: stale && latestRun ? "Assess again" : "Run the assessment" }
    : !decision || outOfDate ? { anchor: "decision", label: decision ? "Record a new decision" : "Record the decision" }
    : null;

  const history = sp.tab === "history";
  const runNumbers = [...new Set(runs.map((r) => r.run_no))];
  const tabs: Tab[] = [
    { href: `/incidents/${id}`, icon: "alert", title: "Response", sub: STATUS_LABEL[incident.status] ?? incident.status, current: !history },
    { href: `/incidents/${id}?tab=history`, icon: "clock", title: "History", sub: `${decisions.length} decision${decisions.length === 1 ? "" : "s"}`, current: history },
  ];

  const [description, containment] = (() => {
    const t = (textQ.data as { description: string | null; containment: string | null }[] | null)?.[0];
    return [t?.description ?? null, t?.containment ?? null];
  })();

  const deadlineRow = (title: string, d: Deadline | undefined, waiting: string) => {
    let line: React.ReactNode = <span className="inv-muted">Not set</span>;
    if (d?.status === "not_required") line = <span className="inv-muted">{outOfDate ? "Switched off by the old decision" : "Not required"}</span>;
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

  return (
    <>
      <PageHeader
        tabs={tabs}
        eyebrow={<><Link href="/incidents" className="inc-crumb">All incidents</Link> / {incident.code}</>}
        title={incident.title}
        meta={<>
          <span><b>{STATUS_LABEL[incident.status] ?? incident.status}</b></span>
          {c72Left && <span className={c72Left.overdue || hoursUsed >= 48 ? "warn" : undefined}>Commissioner notice {c72Left.overdue ? `overdue by ${c72Left.text.replace(" overdue", "")}` : `due: ${c72Left.text}`}</span>}
          {outOfDate && <span className="warn">Decision out of date</span>}
          {decision && !outOfDate && <span>{decisionText(decision)}</span>}
        </>}
        action={next ? { href: `/incidents/${id}#${next.anchor}`, label: next.label } : undefined}
        ring={ring}
        ringLabel={ringLabel}
      />
      <main id="main" className="hub-main">
        {history ? (
          <div className="inc-history">
            <section className="hub-card inc-still" aria-labelledby="h-dec">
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
            <section className="hub-card inc-still" aria-labelledby="h-run">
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
          <div className="inv-detail">
            <div className="inv-main inc-main">
              {outOfDate && (
                <p role="status" className="inc-warn">
                  <Icon name="alert" className="size-4" />
                  <span>The facts or the assessment changed after the last decision. {canEdit ? "Record a new decision." : "A new decision is needed."} Until then the deadlines still follow the old one.</span>
                </p>
              )}
              <ExposureCard incidentId={id} canEdit={canEdit} linked={linked} linkable={linkable} saved={savedIds}
                gone={gone} people={incident.individuals_affected} confirmed={confirmed}
                exposed={exposed.map((e) => ({ name: e.field_name_snapshot, category: e.category_snapshot, sensitive: e.sensitive_snapshot }))} />
              <AssessmentCard incidentId={id} canEdit={canEdit} confirmed={confirmed} run={latestRun} stale={stale} rules={rules} />
              <DecisionCard incidentId={id} canEdit={canEdit} ready={ready} run={latestRun} outOfDate={outOfDate}
                suggestion={ready ? { commissioner: s!.notify_commissioner, subjects: s!.notify_subjects, because: met } : null}
                current={decision ? {
                  id: decision.id, text: decisionText(decision), commissioner: decision.notify_commissioner, subjects: decision.notify_subjects,
                  reason: decision.reason, by: name(decision.decided_by), at: kl(decision.decided_at),
                } : null} />
            </div>
            <aside className="inv-side inc-side">
              <section className="hub-card inc-still" aria-labelledby="dl-h">
                <h2 id="dl-h" className="inv-h"><Icon name="clock" />Deadlines</h2>
                <dl className="inc-dl">
                  {deadlineRow("Commissioner, 72 hours", c72, "Not started")}
                  {deadlineRow("People affected, 7 days", find("subjects_7d"), "7-day clock starts after the Commissioner is notified.")}
                  {deadlineRow("Extra information, 30 days", find("followup_30d"), "Starts after the Commissioner is notified.")}
                </dl>
                {c72?.status === "open" && !closed && <p className="inv-note">Recording that a notice was sent is coming with approvals.</p>}
              </section>
              <section className="hub-card inc-still" aria-labelledby="rep-h">
                <h2 id="rep-h" className="inv-h"><Icon name="inbox" />The report</h2>
                <dl className="inc-dl">
                  <div><dt>Incident type</dt><dd>{canEdit
                    ? <TypeForm incidentId={id} type={incident.incident_type as IncidentType} />
                    : TYPE_LABEL[incident.incident_type as IncidentType]}</dd></div>
                  <div><dt>Reported by</dt><dd>{name(incident.reported_by)} · {kl(incident.reported_at)}</dd></div>
                  <div><dt>Business became aware</dt><dd>{kl(incident.aware_at)}</dd></div>
                  <div><dt>What happened</dt><dd className="inc-text">{description ?? "Not recorded"}</dd></div>
                  {containment && <div><dt>Containment</dt><dd className="inc-text">{containment}</dd></div>}
                </dl>
              </section>
            </aside>
          </div>
        )}
      </main>
    </>
  );
}
