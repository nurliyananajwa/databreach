"use server";

import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type Found = { key: string; group: "Breaches" | "My reports" | "Tasks" | "Data sets"; label: string; sub: string; href: string };

const MAX = 5; // of each kind
const day = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });

// What the search finds besides pages: breaches, tasks and data sets. It asks
// as the person signed in, so the database's own rules (RLS) decide what can
// come back: Staff get only the breaches they reported and the tasks given to
// them. Data sets are left out for Staff, who have no inventory page.
// Returns null when something couldn't be loaded.
export async function findInApp(query: string): Promise<Found[] | null> {
  const me = await getCurrentUser(); // signed-in, active people only (redirects otherwise)
  const q = String(query ?? "").trim().slice(0, 80);
  if (q.length < 2) return [];
  const words = q.split(/\s+/).slice(0, 8);
  // %, _ and \ are wildcards to the database, and * to its web service: search for them as typed
  const like = (w: string) => `%${w.replace(/\*/g, "").replace(/[\\%_]/g, (c) => "\\" + c)}%`;
  const db = await createClient();
  const staff = me.role === "staff";

  const inc = () => db.from("incidents").select("id, code, title, status, reported_at").order("reported_at", { ascending: false }).limit(MAX);
  const sets = () => db.from("data_sets").select("id, code, name, storage_location").eq("status", "active").order("code").limit(MAX);
  const none = Promise.resolve({ data: [], error: null });
  const [byCode, byTitle, setCode, setName, tasks] = await Promise.all([
    inc().ilike("code", like(q)),
    words.reduce((r, w) => r.ilike("title", like(w)), inc()),
    staff ? none : sets().ilike("code", like(q)),
    staff ? none : words.reduce((r, w) => r.ilike("name", like(w)), sets()),
    db.rpc("list_tasks"), // Staff get only their own
  ]);
  if ([byCode, byTitle, setCode, setName, tasks].some((r) => r.error)) return null;

  const once = <T extends { id: string }>(rows: T[]) => [...new Map(rows.map((r) => [r.id, r])).values()].slice(0, MAX);
  type I = { id: string; code: string; title: string; status: string; reported_at: string };
  type S = { id: string; code: string; name: string; storage_location: string };
  type T = { id: string; title: string; incident_code: string; completed_at: string | null; due_at: string | null };
  const has = (t: string) => words.every((w) => t.toLowerCase().includes(w.toLowerCase()));
  return [
    ...once([...(byCode.data ?? []), ...(byTitle.data ?? [])] as I[]).map((i): Found => ({
      key: "i:" + i.id, group: staff ? "My reports" : "Breaches", label: i.title, sub: `${i.code} · ${i.status === "closed" ? "closed" : "open"} · reported ${day.format(new Date(i.reported_at))}`,
      href: staff ? (i.status === "closed" ? "/my-reports?view=closed" : "/my-reports") : `/incidents/${i.id}`,
    })),
    ...((tasks.data ?? []) as T[]).filter((t) => has(`${t.title} ${t.incident_code}`)).slice(0, MAX).map((t): Found => ({
      key: "t:" + t.id, group: "Tasks", label: t.title, sub: `${t.incident_code} · ${t.completed_at ? "done" : t.due_at ? `due ${day.format(new Date(t.due_at))}` : "open"}`,
      href: t.completed_at ? "/tasks?view=done" : "/tasks",
    })),
    ...once([...(setCode.data ?? []), ...(setName.data ?? [])] as S[]).map((s): Found => ({ key: "s:" + s.id, group: "Data sets", label: s.name, sub: `${s.code} · ${s.storage_location}`, href: `/inventory/${s.id}` })),
  ];
}
