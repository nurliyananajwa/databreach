import type { createClient } from "@/lib/supabase/server";

// One rule for "unread" everywhere (the bell, Home): an alert stops counting
// once nothing can be done about it, because its incident is closed or its
// deadline is no longer open. It still shows on the Notifications page.
//
// The rule runs in the database, before anything is counted, so old alerts
// can never crowd out live ones. Three exact counts, which never overlap:
// alerts about a report (no incident, since migration 17), alerts about an
// incident with no deadline, and alerts whose deadline is still open. RLS
// limits all three to this person.
//
// Staff are different: they may read only the incidents they reported, so a
// join on incidents would drop the alerts about tasks on anyone else's. Their
// alerts are about tasks, so for them an alert counts while it is about a
// breach where they still have a task to do (an incident with an open task
// cannot be closed), or a breach they reported that is still open.
type Db = Awaited<ReturnType<typeof createClient>>;

/** For Staff: the breaches their alerts can still be about. */
async function staffScope(db: Db): Promise<string[] | null> {
  const [tasks, mine] = await Promise.all([
    db.rpc("list_tasks"), // their own tasks only, on any breach
    db.from("incidents").select("id").neq("status", "closed"), // RLS: the ones they reported
  ]);
  if (tasks.error || mine.error) return null;
  const open = ((tasks.data ?? []) as { incident_id: string; completed_at: string | null }[]).filter((t) => !t.completed_at).map((t) => t.incident_id);
  return [...new Set([...open, ...((mine.data ?? []) as { id: string }[]).map((r) => r.id)])];
}
// alerts with no breach (saved reports), or about one of these breaches
const inScope = (ids: string[]) => (ids.length ? `incident_id.is.null,incident_id.in.(${ids.join(",")})` : "incident_id.is.null");

/** Unread alerts that still need something doing; null if it couldn't load. */
export async function countUnread(db: Db, staff = false): Promise<number | null> {
  if (staff) {
    const ids = await staffScope(db);
    if (!ids) return null;
    const { count, error } = await db.from("alerts").select("id", { count: "exact", head: true }).is("read_at", null).or(inScope(ids));
    return error ? null : count ?? 0;
  }
  const [report, plain, timed] = await Promise.all([
    db.from("alerts").select("id", { count: "exact", head: true })
      .is("read_at", null).is("incident_id", null),
    db.from("alerts").select("id, incidents!inner(status)", { count: "exact", head: true })
      .is("read_at", null).is("deadline_id", null).neq("incidents.status", "closed"),
    db.from("alerts").select("id, incidents!inner(status), deadlines!inner(status)", { count: "exact", head: true })
      .is("read_at", null).neq("incidents.status", "closed").eq("deadlines.status", "open"),
  ]);
  if (report.error || plain.error || timed.error) return null;
  return (report.count ?? 0) + (plain.count ?? 0) + (timed.count ?? 0);
}

export type PreviewAlert = { id: string; message: string; level: string; kind: import("@/lib/incidents").AlertKind; incident_id: string | null; report_id: string | null; created_at: string;
  /** the breach it is about, and for a deadline which notice */
  incident: { code: string; title: string } | null; notice: string | null };
const COLS = "id, message, level, kind, incident_id, report_id, created_at";

/** The newest unread alerts by the same rule, for the bell's preview. The
 *  newest n of all three groups are always among the newest n of each. */
export async function latestUnread(db: Db, staff = false, n = 6): Promise<PreviewAlert[] | null> {
  if (staff) {
    const ids = await staffScope(db);
    if (!ids) return null;
    // a left join: the breach name comes along where they may read it
    const { data, error } = await db.from("alerts").select(`${COLS}, incidents(code, title)`).is("read_at", null).or(inScope(ids)).order("created_at", { ascending: false }).limit(n);
    if (error) return null;
    return ((data ?? []) as unknown as (Omit<PreviewAlert, "incident" | "notice"> & { incidents: { code: string; title: string } | null })[])
      .map(({ incidents, ...a }) => ({ ...a, incident: incidents, notice: null }));
  }
  const [report, plain, timed] = await Promise.all([
    db.from("alerts").select(COLS).is("read_at", null).is("incident_id", null).order("created_at", { ascending: false }).limit(n),
    db.from("alerts").select(`${COLS}, incidents!inner(status, code, title)`).is("read_at", null).is("deadline_id", null).neq("incidents.status", "closed").order("created_at", { ascending: false }).limit(n),
    db.from("alerts").select(`${COLS}, incidents!inner(status, code, title), deadlines!inner(status, type)`).is("read_at", null).neq("incidents.status", "closed").eq("deadlines.status", "open").order("created_at", { ascending: false }).limit(n),
  ]);
  if (report.error || plain.error || timed.error) return null;
  type Row = Omit<PreviewAlert, "incident" | "notice"> & { incidents?: { code: string; title: string } | null; deadlines?: { type: string } | null };
  const rows = [...(report.data ?? []), ...(plain.data ?? []), ...(timed.data ?? [])] as unknown as Row[];
  const once = [...new Map(rows.map((r) => [r.id, r])).values()]; // the groups don't overlap; this only guards it
  return once.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, n)
    .map(({ id, message, level, kind, incident_id, report_id, created_at, incidents, deadlines }) => ({
      id, message, level, kind, incident_id, report_id, created_at,
      incident: incidents ? { code: incidents.code, title: incidents.title } : null, notice: deadlines?.type ?? null,
    }));
}
