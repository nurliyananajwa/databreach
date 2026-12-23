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

// The parts a person fills in. Facts (dates, data types, people) come from the
// incident each time the draft is saved, so they never go stale in a draft.
// wide: takes the full width of the form. count: a figure, so "36" is enough.
// options: choose from a list (many: tick all that apply). detailFor: choosing one of
// these also needs a few words, kept under "<key>_detail". when: only asked, and only
// needed, while another part has one of these answers.
export type Field = {
  key: string; label: string; hint?: string; rows: number; wide?: boolean; count?: boolean; optional?: boolean;
  max?: number; section?: string; date?: boolean;
  options?: readonly string[]; many?: boolean; detailFor?: readonly string[]; detailLabel?: string;
  when?: { key: string; is: readonly string[] };
};
// The Commissioner accepts a form filled in as far as it is known (Annex B), so
// a list never forces a guess while the 72 hours are running.
export const NOT_KNOWN = "Not known yet";
export const WITHIN_72 = ["Yes", "No"] as const;
export const AFFECTED = ["Data was disclosed to unintended parties", "Data was lost", "Data was temporarily unavailable", "Data was exfiltrated or stolen", "Unauthorised access of personal data", "Others", NOT_KNOWN] as const;
export const CAUSES = ["Cyber incident", "Human error", "System error", "Theft or misuse of information by malicious actors", "Others", NOT_KNOWN] as const;
export const TOLD = ["Yes", "No, but we intend to notify them", "No, and we do not intend to notify them"] as const;
export const TOLD_HOW = ["Direct and individual notification", "Public announcement"] as const;

export const WRITTEN: Record<Recipient, Field[]> = {
  // The official form (DBN Guideline, Annex B), in its order. With the facts below
  // it covers every item of the form and of clause 7.4.
  commissioner: [
    { section: "Your organisation", key: "address", label: "Address of the organisation", rows: 1, max: 300, wide: true },
    { key: "contact", label: "Who the Commissioner can contact", hint: "name, role, phone and email", rows: 1, max: 500, wide: true },
    { key: "signed_by", label: "Who signs the notice", hint: "name and role", rows: 1, max: 200 },
    { key: "signed_on", label: "Date on the notice", rows: 1, date: true },
    { section: "The breach", key: "within_72h", label: "Sent within 72 hours of finding out", rows: 1, options: WITHIN_72, detailFor: ["No"], detailLabel: "Reason for the delay", wide: true, max: 1000 },
    { key: "description", label: "What happened", hint: "how it happened and how it was found", rows: 4 },
    { key: "chronology", label: "Order of events", hint: "dates and times, up to when it was found", rows: 4 },
    { key: "how_affected", label: "How the data was affected", hint: "tick all that apply", rows: 1, options: AFFECTED, many: true, detailFor: ["Others"], detailLabel: "Other ways the data was affected", wide: true },
    { key: "cause", label: "Actual or suspected cause", rows: 1, options: CAUSES, detailFor: ["Others"], detailLabel: "The other cause" },
    { key: "cause_found", label: "How the cause was identified", rows: 2, max: 500 },
    { key: "stored_in", label: "Countries where the data is stored", hint: "tick all that apply", rows: 1, options: ["Malaysia", "Other countries", NOT_KNOWN], many: true, detailFor: ["Other countries"], detailLabel: "Which other countries store it" },
    { key: "breach_status", label: "Status of the breach", rows: 1, options: ["In progress", "Rectified or contained"] },
    { key: "other_parties", label: "Other organisations affected", hint: "such as a processor", rows: 1, options: ["No", "Yes", NOT_KNOWN], detailFor: ["Yes"], detailLabel: "Which organisations are affected", wide: true },
    { section: "The data and the people", key: "data_records", label: "Number of data records", hint: "an estimate is fine", rows: 1, count: true, max: 200 },
    { key: "only_malaysians", label: "Only Malaysian citizens affected", rows: 1, options: ["Yes", "No", NOT_KNOWN], detailFor: ["No"], detailLabel: "Which other countries the people are from" },
    { key: "likely_consequences", label: "What it could mean for the people affected", rows: 3, wide: true },
    { section: "What is being done", key: "containment_measures", label: "What has been done to contain it", rows: 3 },
    { key: "measures_for_people", label: "What is being done for the people affected", hint: "done or planned, such as telling them and helping them protect their accounts", rows: 3 },
    { section: "Who has been told", key: "threat_contact", label: "Contact with the person behind the breach", rows: 1, options: ["Yes", "No", "Not applicable, nobody is behind it", NOT_KNOWN] },
    { key: "other_regulators", label: "Other authorities told, or to be told", hint: "such as the police", rows: 1, options: ["No", "Yes", NOT_KNOWN], detailFor: ["Yes"], detailLabel: "Which authorities" },
    { key: "people_told", label: "People affected have been told", rows: 1, options: TOLD, detailFor: [TOLD[2]], detailLabel: "Why they will not be told" },
    { key: "people_told_how", label: "How they were told", rows: 1, options: TOLD_HOW, when: { key: "people_told", is: ["Yes"] } },
    { section: "Anything else", key: "additional", label: "Additional information", rows: 3, max: 1000, optional: true, wide: true },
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
    { key: "original_reference", label: "Reference number of the first notice", rows: 1, max: 40, optional: true, wide: true },
    { key: "new_information", label: "What is new since the first notice", rows: 5 },
    { key: "contact", label: "Who the Commissioner can contact", rows: 1, wide: true },
  ],
};

// Facts shown read-only on a Commissioner notice, from prefill_notification().
export const FACTS: { key: string; label: string }[] = [
  { key: "notification_type", label: "Type of notification" },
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

type Draft = Record<string, unknown>;
const texts = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : v === undefined || v === null || v === "" ? [] : [String(v)]);
/** Whether a part is asked at all, given the other answers. */
export const isAsked = (f: Field, draft: Draft) => !f.when || texts(draft[f.when.key]).some((x) => f.when!.is.includes(x));
export const needsDetail = (f: Field, value: unknown) => texts(value).some((x) => f.detailFor?.includes(x));

/** The label of the first part still empty (fewer than 5 characters, no choice made, or no figure for a count), if any. */
export function missingPart(r: Recipient, draft: Draft): string | undefined {
  for (const f of WRITTEN[r]) {
    if (f.optional || !isAsked(f, draft)) continue;
    const value = texts(draft[f.key]);
    if (f.options || f.date) {
      if (!value.length) return f.label;
      if (needsDetail(f, value) && String(draft[`${f.key}_detail`] ?? "").trim().length < 2) return f.detailLabel ?? f.label;
    } else {
      const text = (value[0] ?? "").trim();
      if (text.length < 5 && !(f.count && /\d/.test(text))) return f.label;
    }
  }
}

/** The longest text a part may hold. All parts together stay under the database's limit for a draft. */
export const maxLength = (f: Field) => f.max ?? 2000;
export const DETAIL_MAX = 300;
const detailMax = (f: Field) => f.max ?? DETAIL_MAX;

/** The written parts as typed or chosen on the form. Anything not on a list is dropped. */
export function readWritten(r: Recipient, get: (key: string) => string, getAll: (key: string) => string[]): Draft {
  const out: Draft = {};
  for (const f of WRITTEN[r]) {
    if (f.options) {
      const chosen = f.options.filter((o) => getAll(f.key).includes(o));
      out[f.key] = f.many ? chosen : chosen[0] ?? "";
      if (f.detailFor) out[`${f.key}_detail`] = needsDetail(f, chosen) ? get(`${f.key}_detail`).slice(0, detailMax(f)) : "";
    } else if (f.date) out[f.key] = /^\d{4}-\d{2}-\d{2}$/.test(get(f.key)) ? get(f.key) : "";
    else out[f.key] = get(f.key).slice(0, maxLength(f));
  }
  for (const f of WRITTEN[r]) if (!isAsked(f, out)) out[f.key] = "";
  return out;
}

const klDay = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });
/** A part as it reads in the finished notice: "Yes: Royal Malaysia Police". */
export function writtenText(f: Field, draft: Draft): string {
  const value = texts(draft[f.key]);
  if (f.date && value[0]) return klDay.format(new Date(`${value[0]}T00:00:00+08:00`));
  const detail = f.detailFor ? String(draft[`${f.key}_detail`] ?? "").trim() : "";
  return value.join("; ") + (detail ? `: ${detail}` : "");
}

/** What the incident's own records already answer. The Compliance Officer checks and can change all of it. */
export function suggestedAnswers(i: { type: string; awareAt: string; now: number; tellPeople: boolean; peopleToldBy: string | null }): Draft {
  const affected: Record<string, string> = { unauthorised_access: AFFECTED[4], insider_misuse: AFFECTED[4], lost_stolen: AFFECTED[1], wrong_recipient: AFFECTED[0], accidental_disclosure: AFFECTED[0], malware: AFFECTED[2] };
  const cause: Record<string, string> = { unauthorised_access: CAUSES[0], malware: CAUSES[0], wrong_recipient: CAUSES[1], accidental_disclosure: CAUSES[1], insider_misuse: CAUSES[3] };
  return {
    signed_on: toKlInput(new Date(i.now)).slice(0, 10),
    within_72h: i.now <= new Date(i.awareAt).getTime() + 72 * 3.6e6 ? "Yes" : "No",
    how_affected: affected[i.type] ? [affected[i.type]] : [], cause: cause[i.type] ?? "",
    people_told: i.peopleToldBy ? TOLD[0] : i.tellPeople ? TOLD[1] : TOLD[2],
    people_told_how: i.peopleToldBy && /each person|Phone/.test(i.peopleToldBy) ? TOLD_HOW[0] : "",
  };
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
