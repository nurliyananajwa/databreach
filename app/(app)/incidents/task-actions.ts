"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { UUID, failWith, type ActionState } from "@/lib/action-state";
import { fromKlInput } from "@/lib/notices";

// Tasks and closing an incident. The database checks every rule again
// (add_task, update_task, complete_task, close_incident).

const fail = failWith(/^(Say what needs to be done|The due date is in the past|A finished task|Assignee must|Finish every task|Every deadline must|Record a current decision|Incident is closed)/);
const GONE: ActionState = { error: "That task was not found. Please reload the page." };

function refresh(incident: string | null) {
  if (incident) revalidatePath(`/incidents/${incident}`);
  for (const p of ["/tasks", "/incidents", "/register", "/home"]) revalidatePath(p);
}
const read = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

function fields(form: FormData) {
  const title = read(form, "title");
  const assignee = read(form, "assignee");
  const dueRaw = read(form, "due");
  const due = dueRaw ? fromKlInput(dueRaw) : null;
  if (title.length < 3) return { error: "Say what needs to be done." } as const;
  if (assignee && !UUID.test(assignee)) return { error: "Choose who does it." } as const;
  if (dueRaw && !due) return { error: "Enter a due date and time, or leave it empty." } as const;
  return { title: title.slice(0, 160), assignee: assignee || null, due: due?.toISOString() ?? null } as const;
}

export async function addTask(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("dp_lead");
  const incident = read(form, "incident");
  if (!UUID.test(incident)) return GONE;
  const f = fields(form);
  if ("error" in f) return { error: f.error };
  const db = await createClient();
  const { error } = await db.rpc("add_task", { p_incident: incident, p_title: f.title, p_assignee: f.assignee, p_due: f.due });
  if (error) return fail(error.message, "The task could not be added. Please try again.");
  refresh(incident);
  return { ok: f.assignee ? "Task added. They have been told." : "Task added." };
}

export async function updateTask(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("dp_lead");
  const task = read(form, "task");
  const incident = read(form, "incident");
  if (!UUID.test(task)) return GONE;
  const f = fields(form);
  if ("error" in f) return { error: f.error };
  const db = await createClient();
  const { error } = await db.rpc("update_task", { p_task: task, p_title: f.title, p_assignee: f.assignee, p_due: f.due });
  if (error) return fail(error.message, "The task could not be changed. Please try again.");
  refresh(UUID.test(incident) ? incident : null);
  return { ok: "Task changed." };
}

export async function completeTask(_prev: ActionState, form: FormData): Promise<ActionState> {
  const me = await requireRole("staff", "dp_lead", "manager");
  const task = read(form, "task");
  const incident = read(form, "incident");
  if (!UUID.test(task)) return GONE;
  const db = await createClient();
  const { error } = await db.rpc("complete_task", { p_task: task, p_note: read(form, "note").slice(0, 300) || null });
  if (error) return error.code === "P0002" ? GONE : fail(error.message, "It could not be marked done. Please try again.");
  // The "new task" alert has done its job; mark the doer's own copy read so the
  // bell doesn't keep pointing at a task that is finished.
  const { count: stillOpen } = UUID.test(incident)
    ? await db.from("tasks").select("id", { count: "exact", head: true }).eq("incident_id", incident).eq("assignee_id", me.id).is("completed_at", null)
    : { count: 1 };
  if (stillOpen === 0) {
    await db.from("alerts").update({ read_at: new Date().toISOString() })
      .eq("user_id", me.id).eq("kind", "task").eq("incident_id", incident).is("read_at", null);
  }
  refresh(UUID.test(incident) ? incident : null);
  return { ok: "Done. The Compliance Officer has been told." };
}

export async function closeIncident(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("dp_lead");
  const incident = read(form, "incident");
  if (!UUID.test(incident)) return { error: "That incident was not found. Please reload the page." };
  const db = await createClient();
  const { error } = await db.rpc("close_incident", { p_incident: incident });
  if (error) return fail(error.message, "The incident could not be closed. Please try again.");
  refresh(incident);
  return { ok: "Closed. It stays in the breach register for 2 years." };
}
