// Notices (Sprint 4): what each one holds, and the steps it goes through.
// The system never sends a notice. It drafts one, a Manager approves the
// Commissioner notice (only that one), the business sends it itself, and the
// Compliance Officer records that it was sent.

export type Recipient = "commissioner" | "data_subjects" | "commissioner_update";
export type NoticeStatus = "draft" | "pending_approval" | "approved" | "returned" | "sent";

export type Notice = {
  id: string; incident_id: string; incident_code: string; incident_title: string;
  recipient: Recipient; status: NoticeStatus; draft: Record<string, unknown>; review_note: string | null;
  created_by: string | null; created_at: string; approved_by: string | null; approved_at: string | null;
  sent_at: string | null; sent_by: string | null; method: string | null; reference_no: string | null;
  sent_without_approval: string | null;
};

export const NOTICE_NAME: Record<Recipient, string> = {
  commissioner: "Notice to the Commissioner",
  data_subjects: "Notice to the people affected",
  commissioner_update: "Extra information for the Commissioner",
};

// The parts a person writes. Facts (dates, data types, people) come from the
// incident each time the draft is saved, so they never go stale in a draft.
// wide: takes the full width of the form. count: a figure, so "36" is enough.
export type TextField = { key: string; label: string; hint?: string; rows: number; wide?: boolean; count?: boolean };
export const WRITTEN: Record<Recipient, TextField[]> = {
  // DBN Guideline 7.4: with the facts below, these cover what the Commissioner asks for.
  commissioner: [
    { key: "description", label: "What happened", hint: "how it happened and how it was found", rows: 4 },
    { key: "chronology", label: "Order of events", hint: "dates and times, up to when it was found", rows: 4 },
    { key: "likely_consequences", label: "What it could mean for the people affected", rows: 3 },
    { key: "containment_measures", label: "What has been done to contain it", rows: 3 },
    { key: "measures_for_people", label: "What is being done for the people affected", hint: "done or planned, such as telling them and helping them protect their accounts", rows: 3, wide: true },
    { key: "data_records", label: "Number of data records", hint: "an estimate is fine", rows: 1, count: true },
    { key: "contact", label: "Who the Commissioner can contact", hint: "name, role, email or phone", rows: 1 },
  ],
  // DBN Guideline: a notice to individuals covers these five things.
  data_subjects: [
    { key: "what_happened", label: "What happened", rows: 3 },
    { key: "likely_consequences", label: "What it could mean for you", rows: 3 },
    { key: "measures_taken", label: "What we have done", rows: 3 },
    { key: "steps_for_you", label: "What you can do", rows: 3 },
    { key: "contact", label: "Who to contact", rows: 1, wide: true },
  ],
  commissioner_update: [
    { key: "new_information", label: "What is new since the first notice", rows: 5 },
    { key: "contact", label: "Who the Commissioner can contact", rows: 1, wide: true },
  ],
};

// Facts shown read-only on a Commissioner notice, from prefill_notification().
export const FACTS: { key: string; label: string }[] = [
  { key: "organisation", label: "Organisation" },
  { key: "aware_at", label: "Business became aware" },
  { key: "personal_data_types", label: "Personal data involved" },
  { key: "individuals_affected", label: "People affected" },
  { key: "systems_affected", label: "Where the data was kept" },
  { key: "contains_sensitive_data", label: "Sensitive data" },
];

/** Only the Commissioner notice waits for a Manager (lighter approval, 9 Dec). */
export const needsApproval = (r: Recipient) => r === "commissioner";
/** With under 6 hours left, the Commissioner notice may go out without approval. */
export const FALLBACK_HOURS = 66;

export const STEPS: Record<"approval" | "direct", string[]> = {
  approval: ["Draft", "Waiting for approval", "Approved", "Sent"],
  direct: ["Draft", "Sent"],
};
export function stepOf(r: Recipient, s: NoticeStatus) {
  if (needsApproval(r)) return { draft: 0, returned: 0, pending_approval: 1, approved: 2, sent: 3 }[s];
  return s === "sent" ? 1 : 0;
}

/** Compact summary for the incident's Notices tab. A completed Commissioner
 * notice is never described as "Not started" while another notice is needed. */
export function noticeSummary(
  notices: Pick<Notice, "recipient" | "status">[],
  decision: { notify_commissioner: boolean; notify_subjects: boolean } | null,
  outOfDate = false,
) {
  if (!decision) return outOfDate ? "Decision out of date" : "After the decision";
  if (!decision.notify_commissioner) return "Not needed";
  const sent = notices.filter(n => n.status === "sent");
  const active = notices.filter(n => n.status !== "sent");
  const prefix = sent.length ? `${sent.length} sent · ` : "";
  if (active.some(n => n.status === "approved")) return `${prefix}Approved: record as sent`;
  if (active.some(n => n.status === "pending_approval")) return `${prefix}Waiting for approval`;
  if (active.some(n => n.status === "returned")) return `${prefix}Sent back`;
  if (active.length) return `${prefix}${active.length} draft${active.length === 1 ? "" : "s"}`;
  const required = (["commissioner", ...(decision.notify_subjects ? ["data_subjects"] : [])] as Recipient[]);
  const pending = required.filter(r => !sent.some(n => n.recipient === r)).length;
  if (pending) return sent.length ? `${prefix}${pending} pending` : "Not started";
  return `${sent.length} sent`;
}

/** The first written part still empty (fewer than 5 characters, or no figure for a count), if any. */
export function missingPart(r: Recipient, get: (key: string) => string) {
  return WRITTEN[r].find((f) => {
    const text = get(f.key).trim();
    return text.length < 5 && !(f.count && /\d/.test(text));
  });
}

/** A part added to the form after this notice was finished: the notice never had it. */
export const addedLater = (n: Pick<Notice, "status" | "draft">, key: string) =>
  n.status !== "draft" && n.status !== "returned" && !(key in n.draft);

export const METHODS = ["Email to the Commissioner", "Official online form", "Letter", "Email to each person", "Letter to each person", "Phone call", "Other"] as const;

/** "2026-12-07T10:40" typed in Malaysian time, as a real moment. */
export function fromKlInput(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const d = new Date(`${value}:00+08:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}
/** A moment as the value of a datetime-local box, in Malaysian time. */
export function toKlInput(d: Date): string {
  return new Date(d.getTime() + 8 * 3.6e6).toISOString().slice(0, 16);
}
