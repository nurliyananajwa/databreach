"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { UUID, failWith, type ActionState } from "@/lib/action-state";
import { readReportFilters } from "@/lib/reports";
import { periodDates } from "@/lib/saved-reports";

// Saved reports. The database checks every rule again (prepare_report,
// update_report, approve_report, return_report): roles, separation of duties,
// and that an approved report never changes.

const fail = failWith(/^(Choose a period|A report can cover|Unknown|Recommendations are too long|An approved report|Only a prepared report|You cannot approve|Say what needs to change)/);
const GONE: ActionState = { error: "That report was not found. Please reload the page." };
const read = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

function refresh(id?: string) {
  revalidatePath("/reports");
  revalidatePath("/approvals");
  if (id) revalidatePath(`/reports/${id}`);
}

export async function prepareReport(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("dp_lead");
  const f = readReportFilters(Object.fromEntries(["from", "to", "type", "stage"].map((k) => [k, read(form, k) || undefined])));
  const recs = read(form, "recommendations");
  if (recs.length > 4000) return { error: "Recommendations are too long (4,000 characters at most)." };
  const { from, to } = periodDates(f);
  const db = await createClient();
  const { data, error } = await db.rpc("prepare_report", { p_from: from, p_to: to, p_type: f.type || null, p_stage: f.stage || null, p_recommendations: recs });
  if (error || !data) return fail(error?.message, "The report could not be saved. Please try again.");
  refresh();
  redirect(`/reports/${data}`);
}

export async function updateReport(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("dp_lead");
  const id = read(form, "report");
  if (!UUID.test(id)) return GONE;
  const recs = read(form, "recommendations");
  if (recs.length > 4000) return { error: "Recommendations are too long (4,000 characters at most)." };
  const db = await createClient();
  const { error } = await db.rpc("update_report", { p_report: id, p_recommendations: recs });
  if (error) return fail(error.message, "The report could not be saved. Please try again.");
  refresh(id);
  return { ok: "Saved with the latest data. It is waiting for approval." };
}

export async function reviewReport(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("manager");
  const id = read(form, "report");
  if (!UUID.test(id)) return GONE;
  const db = await createClient();
  if (read(form, "intent") === "return") {
    const note = read(form, "note");
    if (note.length < 5) return { error: "Say what needs to change." };
    const { error } = await db.rpc("return_report", { p_report: id, p_note: note.slice(0, 500) });
    if (error) return fail(error.message, "The report could not be sent back. Please try again.");
    refresh(id);
    return { ok: "Sent back. The Compliance Officer has been told." };
  }
  const { error } = await db.rpc("approve_report", { p_report: id });
  if (error) return fail(error.message, "The report could not be approved. Please try again.");
  refresh(id);
  return { ok: "Approved. The PDF now shows your approval." };
}
