import { requirePage, titleFor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/app/PageHeader";
import type { Tab } from "@/components/app/PageTabs";
import { Card } from "@/components/app/hub/ui";
import CountUp from "@/components/app/hub/CountUp";
import { firstName } from "@/lib/names";
import {
  decisionText, isOutOfDate, runningDeadline, timeLeft, STATUS_LABEL,
  type Deadline, type Decision, type IncidentType,
} from "@/lib/incidents";
import IncidentList, { type Row } from "./IncidentList";

export const generateMetadata = titleFor("/incidents", "Incidents");

type Incident = {
  id: string; code: string; title: string; status: string; incident_type: IncidentType;
  reported_by: string; reported_at: string; needs_reassessment: boolean;
};

export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const db = await createClient();
  const [, sp, incidents, deadlines, decisions, runs, people] = await Promise.all([
    requirePage("/incidents"),
    searchParams,
    db.from("incidents").select("id, code, title, status, incident_type, reported_by, reported_at, needs_reassessment").order("reported_at", { ascending: false }),
    db.from("deadlines").select("incident_id, type, due_at, provisional, met_at, status"),
    db.from("decisions").select("incident_id, notify_commissioner, notify_subjects, assessment_run, decided_at").order("decided_at", { ascending: false }),
    db.from("assessments").select("incident_id, run_no").order("assessed_at", { ascending: false }), // newest first: the API caps rows
    db.from("profiles").select("id, full_name"),
  ]);
  // Never show an empty list when a request failed: it would read as "no breaches".
  const failed = [incidents, deadlines, decisions, runs].some((r) => r.error);

  const now = Date.now();
  const who = new Map((people.data ?? []).map((p) => [p.id as string, firstName(p.full_name as string)]));
  const dls = (deadlines.data ?? []) as (Deadline & { incident_id: string })[];
  const decs = (decisions.data ?? []) as (Decision & { incident_id: string })[];
  const lastRun = new Map<string, number>();
  for (const a of runs.data ?? []) lastRun.set(a.incident_id, Math.max(a.run_no, lastRun.get(a.incident_id) ?? 0));

  const all = ((incidents.data ?? []) as Incident[]).map((i) => {
    const closed = i.status === "closed";
    const running = closed ? undefined : runningDeadline(dls.filter((d) => d.incident_id === i.id));
    const decision = decs.find((d) => d.incident_id === i.id); // newest first
    const outOfDate = !closed && isOutOfDate(decision, lastRun.get(i.id) ?? 0, i.needs_reassessment);
    const left = running ? timeLeft(running.due_at, now) : null;
    // "Register only" switches the clocks off; if the facts changed since, rank it by its 72 hours again.
    const rank = running ?? (outOfDate ? dls.find((d) => d.incident_id === i.id && d.type === "commissioner_72h") : undefined);
    // A passed deadline is the most urgent thing to say, then an out-of-date decision.
    const chip = outOfDate && !left?.overdue ? { text: "Decision out of date", hot: true }
      : left ? { text: left.text, hot: left.overdue || new Date(running!.due_at).getTime() - now < 24 * 3.6e6 }
      : decision ? { text: decisionText(decision), hot: false }
      : { text: closed ? "Closed" : "No deadline", hot: false };
    return {
      row: {
        id: i.id, code: i.code, title: i.title, type: i.incident_type, status: STATUS_LABEL[i.status] ?? i.status,
        by: who.get(i.reported_by) ?? "a former user", chip,
      } satisfies Row,
      closed, stage: i.status, overdue: Boolean(left?.overdue),
      sort: rank ? new Date(rank.due_at).getTime() : Number.MAX_SAFE_INTEGER,
    };
  });

  const closedView = sp.view === "closed";
  const open = all.filter((x) => !x.closed);
  const closed = all.filter((x) => x.closed);
  const shown = closedView ? closed : [...open].sort((a, b) => a.sort - b.sort);
  const n = {
    overdue: open.filter((x) => x.overdue).length,
    unassessed: open.filter((x) => x.stage === "reported").length,
    decided: open.filter((x) => ["decided", "notified", "follow_up"].includes(x.stage)).length,
  };

  const tabs: Tab[] = [
    { href: "/incidents", icon: "alert", title: "Open", sub: `${open.length} in progress`, current: !closedView },
    { href: "/incidents?view=closed", icon: "check", title: "Closed", sub: `${closed.length} finished`, current: closedView },
  ];

  return (
    <>
      <PageHeader tabs={tabs} title="Incidents" intro="Every reported breach and where it is in the response." />
      <main id="main" className="hub-main">
        {failed ? (
          <p role="alert" className="hub-card">The incidents could not be loaded. Please refresh the page.</p>
        ) : (
          <div className="hub-grid">
            <Card icon="clock" title="Overdue" sub="A deadline has passed" delay={0.05}>
              <p className={`hub-big${n.overdue ? " inc-hot" : ""}`}><CountUp value={n.overdue} /><small>of {open.length} open</small></p>
            </Card>
            <Card icon="alert" title="Not assessed" sub="Start these next" delay={0.1}>
              <p className="hub-big"><CountUp value={n.unassessed} /><small>waiting</small></p>
            </Card>
            <Card icon="stamp" title="Decided" sub="A decision is recorded" delay={0.15}>
              <p className="hub-big"><CountUp value={n.decided} /><small>open</small></p>
            </Card>
            <IncidentList rows={shown.map((x) => x.row)} closedView={closedView} />
          </div>
        )}
      </main>
    </>
  );
}
