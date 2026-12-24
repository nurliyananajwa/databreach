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
type Db = Awaited<ReturnType<typeof createClient>>;

/** Unread alerts that still need something doing; null if it couldn't load. */
export async function countUnread(db: Db): Promise<number | null> {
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
export async function latestUnread(db: Db, n = 6): Promise<PreviewAlert[] | null> {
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
