"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { INCIDENT_TYPES, JUDGEMENTS, type IncidentType } from "@/lib/incidents";

// Everything the Compliance Officer does on the incident page. The database
// checks the role, the organisation and the rules again for every call.

export type ActionState = { error?: string; ok?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Messages the database writes for people; anything else is a generic error.
const PLAIN = /^(Number of affected|Select at least|A field does not|Confirm the exposed|Give a reason|Run the assessment|Answer every|A reason of|The exposed data|Choose what kind|Incident is closed)/;
const fail = (message: string | undefined, fallback: string): ActionState =>
  ({ error: message && PLAIN.test(message) ? message : fallback });

async function start(form: FormData) {
  await requireRole("dp_lead");
  const id = String(form.get("incident") ?? "");
  return { id: UUID.test(id) ? id : null, db: await createClient() };
}
function refresh(id: string) {
  revalidatePath(`/incidents/${id}`);
  revalidatePath("/incidents");
  revalidatePath("/home");
}
const BAD: ActionState = { error: "That incident was not found. Please reload the page." };

export async function setType(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { id, db } = await start(form);
  if (!id) return BAD;
  const type = String(form.get("type") ?? "") as IncidentType;
  if (!INCIDENT_TYPES.includes(type)) return { error: "Choose what kind of breach it is." };
  const { error } = await db.rpc("set_incident_type", { p_incident: id, p_type: type });
  if (error) return fail(error.message, "The type could not be changed. Please try again.");
  refresh(id);
  return { ok: "Type saved." };
}

export async function linkDataSet(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { id, db } = await start(form);
  const set = String(form.get("set") ?? "");
  if (!id) return BAD;
  if (!UUID.test(set)) return { error: "Choose a data set to link." };
  const { error } = await db.from("incident_data_sets").insert({ incident_id: id, data_set_id: set });
  if (error) return { error: error.code === "23505" ? "That data set is already linked." : "The data set could not be linked. Please try again." };
  refresh(id);
  return { ok: "Linked. Tick the fields that were exposed, then save." };
}

export async function unlinkDataSet(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { id, db } = await start(form);
  const set = String(form.get("set") ?? "");
  if (!id || !UUID.test(set)) return BAD;
  const { data, error } = await db.from("incident_data_sets").delete().eq("incident_id", id).eq("data_set_id", set).select("id");
  if (error || !data?.length) return { error: "The data set could not be removed. Please try again." };
  refresh(id);
  return { ok: "Removed." };
}

export async function saveExposure(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { id, db } = await start(form);
  if (!id) return BAD;
  const fields = [...new Set(form.getAll("field").map(String).filter((f) => UUID.test(f)))];
  const raw = String(form.get("people") ?? "").replace(/[,\s]/g, "");
  if (!fields.length) return { error: "Tick at least one field that was exposed." };
  if (!/^\d{1,9}$/.test(raw)) return { error: "Enter the number of people affected as a whole number. A best estimate is fine." };
  const people = Number(raw);

  // Saving the same thing again would make the assessment look out of date.
  const [incident, saved, current] = await Promise.all([
    db.from("incidents").select("individuals_affected").eq("id", id).single(),
    db.from("exposed_fields").select("data_field_id, field_name_snapshot, category_snapshot, sensitive_snapshot").eq("incident_id", id),
    db.from("data_fields").select("id, field_name, category, is_sensitive").in("id", fields),
  ]);
  const key = (f: { id: string | null; name: string; category: string; sensitive: boolean }) => `${f.id}|${f.name}|${f.category}|${f.sensitive}`;
  const before = (saved.data ?? []).map((f) => key({ id: f.data_field_id, name: f.field_name_snapshot, category: f.category_snapshot, sensitive: f.sensitive_snapshot })).sort().join();
  const after = (current.data ?? []).map((f) => key({ id: f.id, name: f.field_name, category: f.category, sensitive: f.is_sensitive })).sort().join();
  if (!incident.error && !saved.error && !current.error && before === after && incident.data.individuals_affected === people)
    return { ok: "Nothing changed." };

  const { error } = await db.rpc("confirm_exposure", { p_incident: id, p_fields: fields, p_individuals: people });
  if (error) return fail(error.message, "That could not be saved. Please try again.");
  refresh(id);
  return { ok: "Saved." };
}

export async function runAssessment(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { id, db } = await start(form);
  if (!id) return BAD;
  const judgements: Record<string, { answer: boolean; reason: string }> = {};
  for (const j of JUDGEMENTS) {
    const answer = String(form.get(j.code) ?? "");
    const reason = String(form.get(`${j.code}_reason`) ?? "").trim();
    if (answer !== "yes" && answer !== "no") return { error: "Answer both questions with Yes or No." };
    if (reason.length < 10) return { error: "Give a reason of at least 10 characters for each answer." };
    judgements[j.code] = { answer: answer === "yes", reason: reason.slice(0, 500) };
  }
  const { error } = await db.rpc("run_assessment", { p_incident: id, p_judgements: judgements });
  if (error) return fail(error.message, "The assessment could not be run. Please try again.");
  refresh(id);
  return { ok: "Assessment done." };
}

export async function recordDecision(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { id, db } = await start(form);
  if (!id) return BAD;
  const commissioner = form.get("commissioner") === "on";
  const subjects = form.get("subjects") === "on";
  const reason = String(form.get("reason") ?? "").trim();
  if (subjects && !commissioner) return { error: "People affected are only told after the Commissioner. Tick both." };
  if (reason.length < 10) return { error: "Write a reason of at least 10 characters." };

  // The page may be old: refuse if someone assessed again since it was opened.
  const seen = Number(form.get("run"));
  const { data: latest } = await db.from("assessments").select("run_no").eq("incident_id", id).order("run_no", { ascending: false }).limit(1);
  if (latest?.[0]?.run_no !== seen) { refresh(id); return { error: "The assessment changed since you opened this page. Check it, then decide." }; }

  const { error } = await db.rpc("record_decision", {
    p_incident: id, p_notify_commissioner: commissioner, p_notify_subjects: subjects, p_reason: reason.slice(0, 1000),
  });
  if (error) return fail(error.message, "The decision could not be recorded. Please try again.");
  refresh(id);
  return { ok: "Decision recorded." };
}
