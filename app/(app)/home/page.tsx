import { noNoticeIds } from "@/lib/steps";
import { countUnread } from "@/lib/unread";
import { KIND_GROUP, KIND_GROUPS, type KindGroup } from "@/lib/kinds";
import { requirePage, type CurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import HomeView from "./HomeView";
import type { Deadline as ClockDeadline } from "@/components/app/hub/ClockExplorer";
import { firstName } from "@/lib/names";
import { groupEntries, isSystemRow } from "@/lib/activity";
import { isOutOfDate, type AlertKind } from "@/lib/incidents";

export const metadata = { title: "Home | Data Breach System" };

type RawIncident = {
  id: string; code: string; title: string; status: string; reported_by: string; reported_at: string; aware_at: string | null; needs_reassessment: boolean; deadlines: ClockDeadline[] | null; individuals_affected: number | null;
  assessments: { assessed_at: string; run_no: number }[] | null; notifications: { sent_at: string | null }[] | null; incident_data_sets: { count: number }[] | null;
  decisions: { notify_commissioner: boolean; notify_subjects: boolean; decided_at: string; assessment_run: number }[] | null;
};
const newest = (i: RawIncident) => [...(i.decisions ?? [])].sort((a, b) => b.decided_at.localeCompare(a.decided_at))[0];
const earliest = (xs?: (string | null)[]) => (xs ?? []).filter((x): x is string => !!x).sort()[0] ?? null;

const KL_OFFSET = 8 * 3600 * 1000;

type Deadline = { due_at: string; incidents: { id: string; code: string; title: string; status: string; aware_at: string; deadlines: ClockDeadline[] } | null };

async function load(me: CurrentUser) {
  const db = await createClient();
  const lead = me.role !== "staff";
  // Names, for the initials beside what each person did (RLS: lead roles only).
  const names = me.role !== "staff" ? db.from("profiles").select("id, full_name") : Promise.resolve({ data: [] });
  // The last six months by Malaysian time (UTC+8, no daylight saving), as
  // Reports counts them: each month starts at 00:00 on the 1st in Kuala Lumpur.
  const klNow = new Date(Date.now() + KL_OFFSET);
  const monthStarts = Array.from({ length: 6 }, (_, k) => new Date(Date.UTC(klNow.getUTCFullYear(), klNow.getUTCMonth() - 5 + k, 1) - KL_OFFSET));
  const since = monthStarts[0];
  const [deadlines, incidents, sets, fields, tasks, approvals, people, invites, alerts, audit, mySteps, links, months, unreadCount, notices72, reportsWaiting] = await Promise.all([
    lead
      ? db.from("deadlines").select("due_at, incidents(id, code, title, status, aware_at, deadlines(type, due_at, status, provisional, met_at))").eq("type", "commissioner_72h").eq("status", "open").order("due_at").limit(1)
      : Promise.resolve({ data: [] }),
    // Every open incident, not only the newest: Home counts them (total, by step, not assessed).
    // Step dates and figures for the progress card come along in the same request.
    db.from("incidents").select("id, code, title, status, reported_by, reported_at, aware_at, needs_reassessment, deadlines(type, due_at, status, provisional, met_at), individuals_affected, assessments(assessed_at, run_no), notifications(sent_at), incident_data_sets(count), decisions(notify_commissioner, notify_subjects, decided_at, assessment_run)").neq("status", "closed").order("reported_at", { ascending: false }),
    lead ? db.from("data_sets").select("id, code, name, storage_location, approx_records, owner:profiles!data_sets_owner_id_fkey(is_active), data_fields(is_sensitive)").eq("status", "active").order("code") : Promise.resolve({ data: [] }),
    lead ? db.from("data_fields").select("is_sensitive, data_sets!inner(status)").eq("data_sets.status", "active") : Promise.resolve({ data: [] }),
    db.rpc("list_tasks"),  // Staff get only their own; open tasks come first, due first
    me.role === "manager" ? db.from("notifications").select("created_at, incident_id", { count: "exact" }).eq("status", "pending_approval").order("created_at").limit(1) : Promise.resolve({ count: 0, data: [] }),
    me.role === "manager" ? db.from("profiles").select("role").eq("is_active", true) : Promise.resolve({ data: [] }),
    me.role === "manager" ? db.from("invitations").select("id", { count: "exact", head: true }).is("accepted_at", null).is("revoked_at", null) : Promise.resolve({ count: 0 }),
    db.from("alerts").select("id, message, level, kind, created_at").is("read_at", null).order("created_at", { ascending: false }).limit(20),
    me.role === "manager" ? db.from("audit_log").select("id, table_name, action, created_at, actor_id").order("created_at", { ascending: false }).limit(20) : Promise.resolve({ data: [] }),
    // Staff can't read decisions; this says, for their own reports, whether a notice is needed.
    lead ? Promise.resolve({ data: [], error: null }) : db.rpc("my_report_steps"),
    // For the data map: which data sets each open incident involves (only open
    // ones, so the 1,000-row limit of one request is not reached by old breaches).
    lead ? db.from("incident_data_sets").select("incident_id, data_set_id, incidents!inner(status)").neq("incidents.status", "closed") : Promise.resolve({ data: [] }),
    // For the small chart: when each breach of the last six months began (closed ones too).
    lead ? db.from("incidents").select("aware_at, incident_type").gte("aware_at", since.toISOString()) : Promise.resolve({ data: [] }),
    // For the Notifications slide: unread alerts by the bell's rule (lib/unread.ts).
    countUnread(db, me.role === "staff"),
    // For the Breach register box: every Commissioner deadline, to count notices sent on time, late, or overdue now.
    lead ? db.from("deadlines").select("status, due_at, provisional").eq("type", "commissioner_72h") : Promise.resolve({ data: [] }),
    // Saved reports waiting for the Manager's approval, which Approvals lists beside the notices.
    me.role === "manager" ? db.from("reports").select("id", { count: "exact", head: true }).eq("status", "prepared") : Promise.resolve({ count: 0 }),
  ]);
  const staffNoNotice = noNoticeIds(mySteps);
  // A failed request would otherwise just look like "nothing here": log it, and
  // tell the card, so it says "Couldn't load this" instead of "No alerts".
  const failed: string[] = [];
  for (const [name, r] of Object.entries({ deadlines, incidents, sets, fields, tasks, approvals, people, invites, alerts, audit, links, months, notices72, reportsWaiting })) {
    const err = (r as { error?: { message: string } | null }).error;
    if (err) { console.error(`[home] ${name} query failed: ${err.message}`); failed.push(name); }
  }
  const people_ = ((await names).data ?? []) as { id: string; full_name: string }[];
  const fieldRows = (fields.data ?? []) as { is_sensitive: boolean }[];
  const setRows = (sets.data ?? []) as unknown as { id: string; code: string; name: string; storage_location: string; approx_records: number | null; owner: { is_active: boolean } | null; data_fields: { is_sensitive: boolean }[] | null }[];
  // Breaches begun in each of the last six months, oldest first.
  const begun = ((months.data ?? []) as { aware_at: string | null; incident_type: string | null }[]).filter((r) => !!r.aware_at).map((r) => ({ at: new Date(r.aware_at!), kind: KIND_GROUP[r.incident_type ?? ""] ?? "other" }));
  const awareDates = begun.map((r) => r.at);
  return {
    failed,
    deadline: ((deadlines.data ?? []) as unknown as Deadline[])[0] ?? null,
    incidents: ((incidents.data ?? []) as unknown as RawIncident[]).map((i) => ({
      id: i.id, code: i.code, title: i.title, status: i.status, reported_by: i.reported_by,
      reportedAt: i.reported_at,
      reporter: people_.find((p) => p.id === i.reported_by)?.full_name ?? null,
      awareAt: i.aware_at,
      // Staff can't read deadlines (RLS), so theirs come back empty.
      deadlines: i.deadlines ?? [],
      assessedAt: earliest(i.assessments?.map((a) => a.assessed_at)),
      notifiedAt: earliest(i.notifications?.map((n) => n.sent_at)),
      people: i.individuals_affected,
      places: i.incident_data_sets?.[0]?.count ?? 0,
      // The newest decision says nobody needs to be told, so Notify is not a step for it.
      // (RLS shows decisions to the Compliance Officer and Manager only; staff get none.)
      noNotice: staffNoNotice.has(i.id) || (() => { const d = newest(i); return !!d && !d.notify_commissioner && !d.notify_subjects; })(),
      // An out-of-date decision sends the incident back a step, as on the incident page.
      // Staff can't read decisions, so for them a breach whose facts changed is back at Assess from this flag alone.
      redo: (() => { if (!lead && i.needs_reassessment) return 1 as const; const d = newest(i); if (!d || !isOutOfDate(d, Math.max(0, ...(i.assessments ?? []).map((a) => a.run_no)), i.needs_reassessment)) return undefined; return i.needs_reassessment ? 1 as const : 2 as const; })(),
    })),
    sets: setRows.length,
    dataSets: setRows.map((r) => ({ id: r.id, code: r.code, name: r.name, place: r.storage_location, records: r.approx_records, owned: !!r.owner?.is_active, fields: (r.data_fields ?? []).length, sensitive: (r.data_fields ?? []).filter((f) => f.is_sensitive).length })),
    links: (links.data ?? []) as { incident_id: string; data_set_id: string }[],
    unread: unreadCount,
    // Commissioner notices: sent within 72 hours, sent late, and overdue now (not sent, past due).
    record: ((rows: { status: string; due_at: string; provisional: boolean }[]) => ({
      onTime: rows.filter((r) => r.status === "met").length,
      late: rows.filter((r) => r.status === "missed").length,
      overdue: rows.filter((r) => r.status === "open" && !r.provisional && new Date(r.due_at).getTime() < Date.now()).length,
    }))((notices72.data ?? []) as { status: string; due_at: string; provisional: boolean }[]),
    byMonth: monthStarts.map((m, k) => {
      const inMonth = begun.filter((r) => r.at >= m && (k === 5 || r.at < monthStarts[k + 1]));
      return { month: m.toISOString(), n: inMonth.length, kinds: Object.fromEntries(KIND_GROUPS.map((g) => [g.key, inMonth.filter((r) => r.kind === g.key).length])) as Record<KindGroup, number> };
    }),
    // FR19: a data set nobody is responsible for (or whose owner has left).
    noOwner: setRows.filter((r) => !r.owner?.is_active).length,
    fieldTotal: fieldRows.length,
    fieldSensitive: fieldRows.filter((f) => f.is_sensitive).length,
    // Open and overdue tasks for each incident, from every open task (the list below keeps five).
    tasksBy: ((tasks.data ?? []) as { due_at: string | null; incident_code: string; completed_at: string | null }[]).filter((t) => !t.completed_at).reduce<Record<string, { open: number; late: number }>>((m, t) => {
      const c = (m[t.incident_code] ??= { open: 0, late: 0 }); c.open++; if (t.due_at && new Date(t.due_at).getTime() < Date.now()) c.late++; return m;
    }, {}),
    tasks: ((tasks.data ?? []) as { id: string; title: string; due_at: string | null; assignee_id: string | null; incident_code: string; completed_at: string | null }[])
      .filter((t) => !t.completed_at).slice(0, 5)
      .map((t) => ({ id: t.id, title: t.title, due_at: t.due_at, assignee_id: t.assignee_id, assignee: people_.find((p) => p.id === t.assignee_id)?.full_name ?? null, incidents: { code: t.incident_code } })),
    // notices and saved reports waiting for approval, as the Approvals page lists them
    approvals: (approvals.count ?? 0) + (reportsWaiting.count ?? 0),
    // the incident of the oldest notice waiting for approval, so Home can name it
    approvalIncident: ((approvals as { data?: { incident_id: string }[] }).data ?? [])[0]?.incident_id ?? null,
    people: (people.data ?? []).length,
    // Nobody can handle a breach without an active Compliance Officer.
    leads: ((people.data ?? []) as { role: string }[]).filter((p) => p.role === "dp_lead").length,
    invites: invites.count ?? 0,
    alerts: (alerts.data ?? []) as { id: string; message: string; level: string; kind: AlertKind; created_at: string }[],
    audit: groupEntries(((audit.data ?? []) as { id: number; table_name: string; action: string; created_at: string; actor_id: string | null }[]).map((a) => ({
      ...a,
      actor: !a.actor_id || isSystemRow(a.table_name) ? "System" : (firstName(people_.find((p) => p.id === a.actor_id)?.full_name) || "Someone"),
      actorName: !a.actor_id || isSystemRow(a.table_name) ? null : people_.find((p) => p.id === a.actor_id)?.full_name ?? null,
    }))),
  };
}

export default async function HomePage({ searchParams }: { searchParams: Promise<{ panel?: string }> }) {
  const me = await requirePage("/home");
  const { panel } = await searchParams;
  return <HomeView me={me} d={await load(me)} panel={panel} />;
}

export type HomeData = Awaited<ReturnType<typeof load>>;
