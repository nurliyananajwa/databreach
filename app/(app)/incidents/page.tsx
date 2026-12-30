import { requirePage, titleFor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { peopleNoticeDue, stepOf } from "@/lib/steps";
import {
  decisionText, isOutOfDate, ringOf, runningDeadline, timeLeft, STATUS_LABEL,
  type Deadline, type Decision, type IncidentType,
} from "@/lib/incidents";
import IncidentList, { type Row } from "./IncidentList";
import { KIND_GROUP, KIND_GROUPS } from "@/lib/kinds";
import "./list.css";

export const generateMetadata = titleFor("/incidents", "Incidents");

type Incident = {
  id: string; code: string; title: string; status: string; incident_type: IncidentType;
  reported_by: string; reported_at: string; aware_at: string; needs_reassessment: boolean;
  deadlines: Deadline[]; decisions: Decision[]; assessments: { run_no: number }[];
};

// Made once: a formatter is slow to create, and the month strip reads every incident.
const MONTH_KEY = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "Asia/Kuala_Lumpur" });
const MONTH_LABEL = new Intl.DateTimeFormat("en-MY", { month: "short", timeZone: "Asia/Kuala_Lumpur" });

export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const db = await createClient();
  const [, sp, incidents, people] = await Promise.all([
    requirePage("/incidents"),
    searchParams,
    // Deadlines, decisions and assessments come inside their incident. Read as separate
    // lists they pass the API's 1,000-row limit at a few hundred incidents and get cut short.
    db.from("incidents").select(`id, code, title, status, incident_type, reported_by, reported_at, aware_at, needs_reassessment,
      deadlines(type, due_at, provisional, met_at, status),
      decisions(notify_commissioner, notify_subjects, assessment_run, decided_at),
      assessments(run_no)`)
      .order("reported_at", { ascending: false }).order("decided_at", { referencedTable: "decisions", ascending: false }),
    db.from("profiles").select("id, full_name"),
  ]);
  // Never show an empty list when a request failed: it would read as "no breaches".
  const failed = Boolean(incidents.error);

  const now = Date.now();
  const who = new Map((people.data ?? []).map((p) => [p.id as string, p.full_name as string]));

  const all = ((incidents.data ?? []) as unknown as Incident[]).map((i) => {
    const closed = i.status === "closed";
    const running = closed ? undefined : runningDeadline(i.deadlines);
    const decision = i.decisions[0] as Decision | undefined; // newest first
    const outOfDate = !closed && isOutOfDate(decision, Math.max(0, ...i.assessments.map((a) => a.run_no)), i.needs_reassessment);
    const left = running ? timeLeft(running.due_at, now) : null;
    // "Register only" switches the clocks off; if the facts changed since, rank it by its 72 hours again.
    const rank = running ?? (outOfDate ? i.deadlines.find((d) => d.type === "commissioner_72h") : undefined);
    // A passed deadline is the most urgent thing to say, then an out-of-date decision.
    const chip = outOfDate && !left?.overdue ? { text: "Decision out of date", hot: true }
      : left ? { text: left.text, hot: left.overdue || new Date(running!.due_at).getTime() - now < 24 * 3.6e6 }
      : decision ? { text: decisionText(decision), hot: false }
      : { text: closed ? "Closed" : "No deadline", hot: false };
    const soon = Boolean(left && !left.overdue && new Date(running!.due_at).getTime() - now < 24 * 3.6e6);
    const tone: Row["tone"] = closed ? "calm" : left?.overdue || outOfDate ? "late" : soon ? "warn" : left ? "run" : decision ? "done" : "calm";
    const step = stepOf(i.status, Boolean(decision && !decision.notify_commissioner), outOfDate ? (i.needs_reassessment ? 1 : 2) : undefined, peopleNoticeDue(i.deadlines));
    const ring = running ? ringOf(running, now) : { share: 0, short: closed || step >= 4 ? "✓" : "–" };
    return {
      row: {
        id: i.id, code: i.code, title: i.title, type: i.incident_type, status: STATUS_LABEL[i.status] ?? i.status,
        by: who.get(i.reported_by) ?? "A former user", chip, tone, ring,
        step, reported: i.reported_at,
      } satisfies Row,
      aware: i.aware_at, closed, stage: i.status, overdue: Boolean(left?.overdue),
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

  // Per month by when the business became aware (as on Home and Reports), last 6 months, open and closed, split by kind.
  const perMonth = new Map<string, Map<string, number>>();
  for (const x of all) {
    const k = MONTH_KEY.format(new Date(x.aware)), g = KIND_GROUP[x.row.type] ?? "other";
    const m = perMonth.get(k) ?? new Map<string, number>(); m.set(g, (m.get(g) ?? 0) + 1); perMonth.set(k, m);
  }
  // Counted from the Malaysian date (UTC+8), so the newest column is this month in Kuala Lumpur.
  const months = Array.from({ length: 6 }, (_, k) => { const d = new Date(now + 8 * 3.6e6); d.setUTCDate(15); d.setUTCMonth(d.getUTCMonth() - 5 + k); return d; })
    .map((d, k) => {
      const m = perMonth.get(MONTH_KEY.format(d));
      const parts = KIND_GROUPS.map((g) => ({ key: g.key, n: m?.get(g.key) ?? 0 }));
      return { label: MONTH_LABEL.format(d), now: k === 5, n: parts.reduce((a, p) => a + p.n, 0), parts };
    });

  return (
    <main id="main" className="dash il">
      {failed ? (
        <section className="dash-panel il-main"><p role="alert">The incidents could not be loaded. Please refresh the page.</p></section>
      ) : (
        <IncidentList rows={shown.map((x) => x.row)} closedView={closedView} months={months}
          head={<>
            <div className="dash-ph">
              <div><h1 id="inc-h">Incidents</h1><p>Every reported breach and where it is in the response. {closedView ? "Kept for at least two years." : "Most urgent first."}</p></div>
              <nav className="dash-pills il-views" aria-label="Views of this page">
                <Link href="/incidents" className="dash-pill" aria-current={!closedView ? "page" : undefined}>Open <b>{open.length}</b></Link>
                <Link href="/incidents?view=closed" className="dash-pill" aria-current={closedView ? "page" : undefined}>Closed <b>{closed.length}</b></Link>
              </nav>
            </div>
            <dl className="hub-stats il-stats">
              <div><dt>Open</dt><dd>{open.length}</dd><small>in progress</small></div>
              <div className={n.overdue ? "late" : undefined}><dt>Overdue</dt><dd>{n.overdue}</dd><small>past a deadline</small></div>
              <div className={n.unassessed ? "warn" : undefined}><dt>Not assessed</dt><dd>{n.unassessed}</dd><small>still on step 1</small></div>
              <div><dt>Decided</dt><dd>{n.decided}</dd><small>notices next or sent</small></div>
            </dl>
          </>} />
      )}
    </main>
  );
}
