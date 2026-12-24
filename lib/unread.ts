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
