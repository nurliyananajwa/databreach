// Shared by the incident pages, the report form and their server actions.

export const INCIDENT_TYPES = [
  "unauthorised_access", "lost_stolen", "wrong_recipient", "accidental_disclosure", "malware", "insider_misuse", "other",
] as const;
export type IncidentType = (typeof INCIDENT_TYPES)[number];

export const TYPE_LABEL: Record<IncidentType, string> = {
  unauthorised_access: "Hacking or unauthorised access",
  lost_stolen: "Lost or stolen device or paper",
  wrong_recipient: "Sent to the wrong person",
  accidental_disclosure: "Accidentally shared or published",
  malware: "Ransomware or malware",
  insider_misuse: "Misuse by an insider",
  other: "Other",
};

export const STATUS_LABEL: Record<string, string> = {
  reported: "Reported", assessing: "Assessing", decided: "Decided",
  notified: "Notified", follow_up: "Follow-up", closed: "Closed",
};

// An alert's small label, from its kind (set by the database, migration 16).
export type AlertKind = "deadline" | "new_report" | "task" | "approval" | "returned" | "approved" | "report_approval" | "report_approved" | "report_returned";
const ALERT_LABEL: Record<Exclude<AlertKind, "deadline">, string> = {
  new_report: "New report", task: "Task", approval: "Approval", returned: "Sent back", approved: "Approved",
  report_approval: "Report", report_approved: "Report approved", report_returned: "Report sent back",
};
export function alertLabel(a: { level: string; kind: AlertKind }) {
  if (a.kind !== "deadline") return ALERT_LABEL[a.kind];
  return a.level === "info" ? "Reminder" : "Deadline";
}
/** Where an alert leads. Staff only get task alerts, which open the Tasks page. */
export function alertHref(a: { kind: AlertKind; incident_id: string | null; report_id?: string | null }) {
  if (a.kind.startsWith("report_")) return a.report_id ? `/reports/${a.report_id}` : "/reports";
  if (a.kind === "task") return "/tasks";
  if (a.kind === "approval") return "/approvals";
  if (!a.incident_id) return null;
  return a.kind === "approved" || a.kind === "returned" ? `/incidents/${a.incident_id}?tab=notices` : `/incidents/${a.incident_id}`;
}

// ---- the incident list and incident page ----

export type DeadlineType = "commissioner_72h" | "subjects_7d" | "followup_30d";
export type Deadline = { type: DeadlineType; due_at: string; provisional: boolean; met_at: string | null; status: "open" | "met" | "missed" | "not_required" };
export type Decision = { notify_commissioner: boolean; notify_subjects: boolean; assessment_run: number };

export const klDateTime = new Intl.DateTimeFormat("en-MY", {
  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur",
});

/** "19 h left", "8 days overdue". Only for a deadline that is really running. */
export function timeLeft(dueAt: string, now: number) {
  const ms = new Date(dueAt).getTime() - now;
  const hours = Math.floor(Math.abs(ms) / 3.6e6);
  const span = hours >= 96 ? `${Math.floor(hours / 24)} days` : hours >= 1 ? `${hours} h` : "under 1 h";
  return { overdue: ms < 0, text: ms < 0 ? `${span} overdue` : `${span} left` };
}

const H_MS = 3.6e6;
const SPAN: Record<string, number> = { commissioner_72h: 72 * H_MS, subjects_7d: 168 * H_MS, followup_30d: 720 * H_MS };
/** For a small time ring: the share of the time limit used (above 1 when
 *  overdue), and a short label such as "21h" or "3d". */
export function ringOf(d: { type: string; due_at: string }, now: number) {
  const ms = new Date(d.due_at).getTime() - now, hrs = Math.abs(ms) / H_MS;
  return { share: 1 - ms / (SPAN[d.type] ?? 72 * H_MS), short: hrs >= 48 ? `${Math.floor(hrs / 24)}d` : `${Math.max(1, Math.floor(hrs))}h` };
}

/** The open deadline that is due first. Provisional ones have not started. */
export function runningDeadline<T extends Deadline>(deadlines: T[]): T | undefined {
  return deadlines.filter((d) => d.status === "open" && !d.provisional).sort((a, b) => a.due_at.localeCompare(b.due_at))[0];
}

/** The facts or the assessment moved on after the decision was recorded. */
export function isOutOfDate(decision: Decision | undefined, latestRun: number, needsReassessment: boolean) {
  return Boolean(decision) && (needsReassessment || decision!.assessment_run < latestRun);
}

/** For use mid-sentence; keeps "Commissioner" capitalised. */
export const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export function decisionText(d: { notify_commissioner: boolean; notify_subjects: boolean }) {
  if (d.notify_subjects) return "Notify the Commissioner and the people affected";
  if (d.notify_commissioner) return "Notify the Commissioner only";
  return "Register only";
}

// Table 24, in the order the page shows them, in plain words.
export const CRITERIA = {
  SCALE_1000: "More than 1,000 people",
  SENSITIVE_DATA: "Sensitive data",
  FINANCIAL_LOSS: "Financial loss or credit",
  IDENTITY_FRAUD: "Identity fraud",
  PHYSICAL_PROPERTY: "Physical harm or loss of property",
  ILLEGAL_MISUSE: "Illegal misuse",
} as const;
export type CriterionCode = keyof typeof CRITERIA;
export const CRITERION_ORDER = Object.keys(CRITERIA) as CriterionCode[];

// The two rules a person has to judge.
export const JUDGEMENTS = [
  { code: "PHYSICAL_PROPERTY", question: "Could it cause physical harm, or damage to or loss of property?" },
  { code: "ILLEGAL_MISUSE", question: "Could the data be misused for something illegal?" },
] as const;
export const RESULT_LABEL: Record<string, string> = { met: "Met", not_met: "Not met", needs_judgement: "Needs your answer" };
