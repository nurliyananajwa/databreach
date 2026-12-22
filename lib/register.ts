// The breach register (Sprint 4): shared by the page and its CSV download, so
// both always show the same rows and columns.
import { STATUS_LABEL, TYPE_LABEL, type IncidentType } from "./incidents";

export type RegisterRow = {
  incident_id: string; code: string; title: string; incident_type: IncidentType; status: string;
  aware_at: string; reported_at: string; individuals_affected: number | null;
  data_types: string[]; sensitive: boolean; decision: string | null; decision_reason: string | null;
  decided_at: string | null; decision_current: boolean;
  commissioner_sent_at: string | null; subjects_sent_at: string | null; delay_reason: string | null;
  closed_at: string | null; retain_until: string | null;
};

/** The details DBN Guideline 14.1 asks for besides the row itself (migration 21). */
export type RegisterDetails = { incident_id: string; data_records: string | null; chronology: string | null; likely_consequences: string | null };
export const DETAILS: { key: Exclude<keyof RegisterDetails, "incident_id">; label: string }[] = [
  { key: "data_records", label: "Number of data records" },
  { key: "chronology", label: "Order of events" },
  { key: "likely_consequences", label: "What it could mean for the people affected" },
];
/** By incident; null when the database does not have migration 21 yet, so the pages leave the details out. */
export function readDetails(q: { data: unknown; error: { code?: string } | null }): { details: Map<string, RegisterDetails> | null; failed: boolean } {
  if (q.error) return { details: null, failed: q.error.code !== "PGRST202" };
  return { details: new Map(((q.data ?? []) as RegisterDetails[]).map((d) => [d.incident_id, d])), failed: false };
}

export const VIEWS = ["all", "notified", "register"] as const;
export type View = (typeof VIEWS)[number];
export type Filters = { view: View; q: string; type: IncidentType | ""; year: string };

export function readFilters(sp: Record<string, string | undefined>): Filters {
  const view = VIEWS.includes(sp.view as View) ? (sp.view as View) : "all";
  const type = sp.type && Object.hasOwn(TYPE_LABEL, sp.type) ? (sp.type as IncidentType) : "";
  const year = /^\d{4}$/.test(sp.year ?? "") ? sp.year! : "";
  return { view, q: (sp.q ?? "").trim().slice(0, 80), type, year };
}

const klYear = (iso: string) => new Intl.DateTimeFormat("en-MY", { year: "numeric", timeZone: "Asia/Kuala_Lumpur" }).format(new Date(iso));

export const isNotified = (r: RegisterRow) => Boolean(r.commissioner_sent_at || r.subjects_sent_at);
/** No decision yet, or the decision is out of date. One rule for the dashboard and the saved report. */
export const isUndecided = (r: RegisterRow) => !r.decision || !r.decision_current;
export const isRegisterOnly = (r: RegisterRow) => r.decision === "Register only" && r.decision_current;

export function applyFilters(rows: RegisterRow[], f: Filters) {
  const q = f.q.toLowerCase();
  return rows.filter((r) =>
    (f.view === "all" || (f.view === "notified" ? isNotified(r) : isRegisterOnly(r)))
    && (!f.type || r.incident_type === f.type)
    && (!f.year || klYear(r.aware_at) === f.year)
    && (!q || r.code.toLowerCase().includes(q) || r.title.toLowerCase().includes(q)));
}

export const years = (rows: RegisterRow[]) => [...new Set(rows.map((r) => klYear(r.aware_at)))].sort().reverse();

export const decisionShort = (r: RegisterRow) =>
  !r.decision ? "Not decided yet"
    : r.decision.startsWith("Notify the Commissioner and") ? "Commissioner and people"
    : r.decision === "Notify the Commissioner only" ? "Commissioner only" : "Register only";

/** "late" when the Commissioner was told after the 72 hours. */
export const toldLate = (r: RegisterRow) =>
  Boolean(r.commissioner_sent_at && new Date(r.commissioner_sent_at).getTime() > new Date(r.aware_at).getTime() + 72 * 3.6e6);

const klFull = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });
const at = (iso: string | null) => (iso ? klFull.format(new Date(iso)).replace(",", "") : "");

// CSV columns, in order. Times are Malaysian time (24-hour).
export const CSV_COLUMNS: [string, (r: RegisterRow) => string][] = [
  ["Incident", (r) => r.code],
  ["Title", (r) => r.title],
  ["Type", (r) => TYPE_LABEL[r.incident_type] ?? r.incident_type],
  ["Became aware (MYT)", (r) => at(r.aware_at)],
  ["Reported (MYT)", (r) => at(r.reported_at)],
  ["People affected", (r) => (r.individuals_affected === null ? "" : String(r.individuals_affected))],
  ["Personal data", (r) => r.data_types.join("; ")],
  ["Sensitive data", (r) => (r.sensitive ? "Yes" : "No")],
  ["Decision", (r) => r.decision ?? "Not decided yet"],
  ["Decision is current", (r) => (r.decision ? (r.decision_current ? "Yes" : "No, out of date") : "")],
  ["Reason for the decision", (r) => r.decision_reason ?? ""],
  ["Decided (MYT)", (r) => at(r.decided_at)],
  ["Commissioner notified (MYT)", (r) => at(r.commissioner_sent_at)],
  ["Within 72 hours", (r) => (r.commissioner_sent_at ? (toldLate(r) ? "No" : "Yes") : "")],
  ["Reason for delay", (r) => r.delay_reason ?? ""],
  ["People affected notified (MYT)", (r) => at(r.subjects_sent_at)],
  ["Stage", (r) => STATUS_LABEL[r.status] ?? r.status],
  ["Closed (MYT)", (r) => at(r.closed_at)],
  ["Keep until", (r) => r.retain_until ?? ""],
];

/** One CSV cell. A leading = + - @ is neutralised so a spreadsheet never runs it as a formula. */
export function csvCell(v: string) {
  const safe = /^(?:\s*[=+\-@＝＋－＠]|[\t\r\n])/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: RegisterRow[], details: Map<string, RegisterDetails> | null = null) {
  const extra = details ? DETAILS : [];
  const lines = [[...CSV_COLUMNS.map(([h]) => h), ...extra.map((d) => d.label)].map(csvCell).join(",")];
  for (const r of rows) lines.push([...CSV_COLUMNS.map(([, get]) => get(r)), ...extra.map((d) => details?.get(r.incident_id)?.[d.key] ?? "")].map(csvCell).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n";  // BOM so Excel reads it as UTF-8
}
