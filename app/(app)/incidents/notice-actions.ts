"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { UUID, failWith, afterDraftSave, type ActionState } from "@/lib/action-state";
import type { RegisterDetails } from "@/lib/register";
import { METHODS, fromKlInput, missingPart, needsApproval, readWritten, suggestedAnswers, type Notice, type Recipient } from "@/lib/notices";

// Notices: the Compliance Officer drafts and records them as sent; the Manager
// approves or sends back the Commissioner notice. The database checks every
// rule again (migrations 16 and 18).

const fail = failWith(/^(Record a decision first|The decision is out of date|The current decision does not|Extra information needs|This notice already has|Only drafts|You cannot approve|Say what needs to change|Sent time must|Say how it was sent|Sent after 72 hours|Incident is closed|Only the Commissioner notice|The Commissioner notice needs|Say why it is going out)/);
const RECIPIENTS: Recipient[] = ["commissioner", "data_subjects", "commissioner_update"];
const GONE: ActionState = { error: "That notice was not found. Please reload the page." };
const MOVED: ActionState = { error: "Someone changed this notice since you opened the page. Please reload it." };

function refresh(incident: string | null) {
  if (incident) revalidatePath(`/incidents/${incident}`);
  for (const p of ["/incidents", "/approvals", "/register", "/home"]) revalidatePath(p);
}
const read = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

/** The written parts from the form, plus (for the Commissioner) today's facts. */
async function buildDraft(db: Awaited<ReturnType<typeof createClient>>, incident: string, recipient: Recipient, form: FormData | null) {
  const facts = recipient === "commissioner" ? await db.rpc("prefill_notification", { p_incident: incident }) : null;
  if (facts?.error) return null;
  const base = (facts?.data ?? {}) as Record<string, unknown>;
  if (recipient === "commissioner") base.notification_type = "New notification";
  // A new draft starts from what the incident already says.
  const written = form
    ? readWritten(recipient, (k) => read(form, k), (k) => form.getAll(k).map(String))
    : readWritten(recipient, (k) => (k === "description" || k === "containment_measures" ? String(base[k] ?? "") : ""), () => []);
  return { ...base, ...written };
}

export async function startNotice(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("dp_lead");
  const incident = read(form, "incident");
  const recipient = read(form, "recipient") as Recipient;
  if (!UUID.test(incident) || !RECIPIENTS.includes(recipient)) return GONE;
  const db = await createClient();
  // The notice to the people affected starts from the Commissioner notice, if there is one.
  let draft = await buildDraft(db, incident, recipient, null);
  if (!draft) return { error: "The draft could not be started. Please try again." };
  if (recipient === "commissioner") {
    const [{ data }, inc, dec, notices] = await Promise.all([
      db.rpc("register_details", { p_incident: incident }),   // what the register already says about this breach
      db.from("incidents").select("incident_type, aware_at").eq("id", incident).maybeSingle(),
      db.from("decisions").select("notify_subjects").eq("incident_id", incident).order("decided_at", { ascending: false }).limit(1),
      db.rpc("list_notices", { p_incident: incident }),
    ]);
    if (inc.data) draft = { ...draft, ...suggestedAnswers({
      type: inc.data.incident_type, awareAt: inc.data.aware_at, now: Date.now(), tellPeople: Boolean(dec.data?.[0]?.notify_subjects),
      peopleToldBy: ((notices.data ?? []) as Notice[]).find((n) => n.recipient === "data_subjects" && n.status === "sent")?.method ?? null,
    }) };
    const d = (data as RegisterDetails[] | null)?.[0];
    if (d) draft = { ...draft, data_records: d.data_records ?? "", chronology: d.chronology ?? "", likely_consequences: d.likely_consequences ?? "",
      ...(d.containment_measures && { containment_measures: d.containment_measures }) };
  }
  if (recipient === "commissioner_update") {
    const { data } = await db.rpc("list_notices", { p_incident: incident });
    draft = { ...draft, original_reference: ((data ?? []) as Notice[]).find((n) => n.recipient === "commissioner" && n.status === "sent")?.reference_no ?? "" };
  }
  if (recipient === "data_subjects") {
    const { data } = await db.rpc("list_notices", { p_incident: incident });
    const c = (data as { recipient: string; draft: Record<string, string> }[] | null)?.find((n) => n.recipient === "commissioner")?.draft;
    if (c) draft = { what_happened: c.description ?? "", likely_consequences: c.likely_consequences ?? "", measures_taken: c.containment_measures ?? "", steps_for_you: "", contact: c.contact ?? "" };
  }
  const { error } = await db.rpc("save_notification_draft", { p_incident: incident, p_recipient: recipient, p_draft: draft });
  if (error) return fail(error.message, "The draft could not be started. Please try again.");
  refresh(incident);
  return { ok: needsApproval(recipient) ? "Draft started. Check every part, then send it for approval." : "Draft started. Check every part, save it, send it yourself, then record it as sent." };
}

export async function saveNotice(prev: ActionState, form: FormData): Promise<ActionState> {
  return afterDraftSave(prev, await saveNoticeDraft(form));
}

async function saveNoticeDraft(form: FormData): Promise<ActionState> {
  await requireRole("dp_lead");
  const incident = read(form, "incident");
  const notice = read(form, "notice");
  const recipient = read(form, "recipient") as Recipient;
  if (!UUID.test(incident) || !UUID.test(notice) || !RECIPIENTS.includes(recipient)) return GONE;
  const send = form.get("intent") === "submit" && needsApproval(recipient);
  if (send) {
    const empty = missingPart(recipient, readWritten(recipient, (k) => read(form, k), (k) => form.getAll(k).map(String)));
    if (empty) return { error: `Fill in "${empty}" before sending it for approval.` };
  }
  const db = await createClient();
  const draft = await buildDraft(db, incident, recipient, form);
  if (!draft) return { error: "The draft could not be saved. Please try again." };
  const saved = await db.rpc("save_notification_draft", { p_incident: incident, p_recipient: recipient, p_draft: draft, p_notification: notice });
  if (saved.error) return fail(saved.error.message, "The draft could not be saved. Please try again.");
  if (send) {
    const { error } = await db.rpc("submit_notification", { p_notification: notice });
    if (error) return fail(error.message, "Saved, but it could not be sent for approval. Please try again.");
  }
  refresh(incident);
  return { ok: send ? "Sent for approval. The Manager has been told." : needsApproval(recipient) ? "Draft saved." : "Draft saved. When it is ready, send it and record it as sent below." };
}

export async function approveNotice(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("manager");
  const notice = read(form, "notice");
  const incident = read(form, "incident");
  if (!UUID.test(notice)) return GONE;
  const db = await createClient();
  if (form.get("intent") === "return") {
    const note = read(form, "note");
    if (note.length < 5) return { error: "Write a short note saying what needs to change." };
    const { error } = await db.rpc("return_notification", { p_notification: notice, p_note: note.slice(0, 500) });
    if (error) return error.message.startsWith("Notification is") ? MOVED : fail(error.message, "It could not be sent back. Please try again.");
    refresh(UUID.test(incident) ? incident : null);
    return { ok: "Sent back with your note." };
  }
  const { error } = await db.rpc("approve_notification", { p_notification: notice });
  if (error) return error.message.startsWith("Notification is") ? MOVED : fail(error.message, "It could not be approved. Please try again.");
  refresh(UUID.test(incident) ? incident : null);
  return { ok: "Approved. The Compliance Officer has been told to send it." };
}

export async function recordSent(_prev: ActionState, form: FormData): Promise<ActionState> {
  const revision = Number(form.get("draft_revision") ?? 0);
  const result = await recordSentNotice(form);
  return { ...result, draftRevision: Number.isSafeInteger(revision) && revision >= 0 ? revision : 0 };
}

async function recordSentNotice(form: FormData): Promise<ActionState> {
  await requireRole("dp_lead");
  const incident = read(form, "incident");
  const notice = read(form, "notice");
  if (!UUID.test(incident) || !UUID.test(notice)) return GONE;
  const at = fromKlInput(read(form, "sent_at"));
  const method = read(form, "method");
  if (!at) return { error: "Enter the date and time it was sent." };
  if (!(METHODS as readonly string[]).includes(method)) return { error: "Choose how it was sent." };
  const db = await createClient();
  // A notice that skips approval must still be complete, as saved.
  const { data: list } = await db.rpc("list_notices", { p_incident: incident });
  const n = (list as Notice[] | null)?.find((x) => x.id === notice);
  if (!n) return GONE;
  // One waiting for approval was checked when it was sent for approval, and can
  // no longer be edited, so a part added to the form since then must not block it.
  if (n.status === "draft" || n.status === "returned") {
    const empty = missingPart(n.recipient, n.draft);
    if (empty) return { error: `Fill in "${empty}" and save the draft before recording it as sent.` };
  }
  const without = read(form, "without_approval");
  const { error } = await db.rpc("record_notification_sent", {
    p_notification: notice, p_sent_at: at.toISOString(), p_method: method,
    p_reference: read(form, "reference").slice(0, 40) || null, p_delay_reason: read(form, "delay_reason").slice(0, 1000) || null,
    p_without_approval: without.slice(0, 300) || null,
  });
  if (error) return error.message.startsWith("Notification is") ? MOVED : fail(error.message, "It could not be recorded. Please try again.");
  refresh(incident);
  return { ok: without ? "Recorded as sent without approval. The Manager has been told." : "Recorded as sent. The deadlines are updated." };
}

export async function markFollowupDone(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("dp_lead");
  const incident = read(form, "incident");
  if (!UUID.test(incident)) return GONE;
  const db = await createClient();
  const { error } = await db.rpc("mark_followup_done", { p_incident: incident });
  if (error) return fail(error.message, "That could not be saved. Please try again.");
  refresh(incident);
  return { ok: "Saved: nothing more to send." };
}
