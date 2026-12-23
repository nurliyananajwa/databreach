// The Audit log page: plain wording for each entry, and the filters.
// The database writes every entry itself (audit triggers) and nobody can edit
// or delete one; this file only decides how they are shown.
import { describeChange } from "@/lib/activity";
import { ROLE_LABEL, type Role } from "@/lib/roles";

export type AuditRow = {
  id: number; actor_id: string | null; table_name: string; record_id: string; action: string;
  details: { before?: Record<string, unknown>; after?: Record<string, unknown> } | null; created_at: string;
};

/** The areas a Manager can filter by, and the tables in each. */
export const AREAS = {
  breaches: { label: "Breaches and decisions", tables: ["incidents", "incident_data_sets", "exposed_fields", "assessments", "decisions"] },
  notices: { label: "Notices", tables: ["notifications"] },
  tasks: { label: "Tasks", tables: ["tasks"] },
  inventory: { label: "Data inventory", tables: ["data_sets", "data_fields"] },
  people: { label: "People and access", tables: ["profiles", "invitations"] },
  reports: { label: "Reports", tables: ["reports"] },
  clocks: { label: "Deadline clocks (by the system)", tables: ["deadlines"] },
} as const;
export type Area = keyof typeof AREAS;
const ALL_BUT_CLOCKS = Object.entries(AREAS).filter(([k]) => k !== "clocks").flatMap(([, a]) => a.tables as readonly string[]);

export const PERIODS = { "7": "Last 7 days", "30": "Last 30 days", "365": "Last 12 months", all: "Everything" } as const;
export type Period = keyof typeof PERIODS;

export type AuditFilters = { who: string; area: Area | ""; period: Period; before: number | null };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function readAuditFilters(sp: Record<string, string | undefined>): AuditFilters {
  const area = sp.area && sp.area in AREAS ? (sp.area as Area) : "";
  const period = sp.period && sp.period in PERIODS ? (sp.period as Period) : "30";
  const before = sp.before && /^\d{1,12}$/.test(sp.before) ? Number(sp.before) : null;
  return { who: sp.who && UUID.test(sp.who) ? sp.who : "", area, period, before };
}
export const auditQuery = (f: Partial<AuditFilters>) => {
  const q = new URLSearchParams();
  if (f.who) q.set("who", f.who);
  if (f.area) q.set("area", f.area);
  if (f.period && f.period !== "30") q.set("period", f.period);
  if (f.before) q.set("before", String(f.before));
  const s = q.toString();
  return s ? `?${s}` : "";
};
/** The tables an area covers. With no area, everything except the system's own clocks. */
export const tablesOf = (area: Area | "") => (area ? [...AREAS[area].tables] : ALL_BUT_CLOCKS);

const STATUS: Record<string, string> = {
  reported: "Reported", assessing: "Assessing", decided: "Decided", notified: "Notified", follow_up: "Follow-up", closed: "Closed",
  draft: "draft", pending_approval: "waiting for approval", approved: "approved", returned: "sent back", sent: "sent",
  prepared: "waiting for approval", open: "open", met: "met", missed: "missed", not_required: "not required",
};
const klAt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });

/** Short, readable notes on what changed in an update, for the fields people care about. */
function changes(table: string, before: Record<string, unknown>, after: Record<string, unknown>): string[] {
  const out: string[] = [];
  const changed = (k: string) => k in after && JSON.stringify(before[k]) !== JSON.stringify(after[k]);
  if (table === "profiles") {
    if (changed("role")) out.push(`role ${ROLE_LABEL[before.role as Role] ?? before.role} → ${ROLE_LABEL[after.role as Role] ?? after.role}`);
    if (changed("is_active")) out.push(after.is_active ? "access turned back on" : "access turned off");
    if (changed("full_name")) out.push("name changed");
  }
  if (changed("status")) out.push(`now ${STATUS[String(after.status)] ?? after.status}`);
  if (changed("aware_at") && typeof after.aware_at === "string") out.push(`found-out time set to ${klAt.format(new Date(after.aware_at))}`);
  if (changed("aware_change_reason") && after.aware_change_reason) out.push(`reason: “${after.aware_change_reason}”`);
  if (changed("incident_type")) out.push("type changed");
  if (changed("individuals_affected")) out.push(`people affected: ${after.individuals_affected ?? "not known"}`);
  // Encrypted text: the log says which text was saved, never what it says (migration 23).
  const text = Array.isArray(after.text_saved) ? (after.text_saved as string[]) : [];
  if (text.includes("description")) out.push("description saved");
  if (text.includes("containment")) out.push("containment text saved");
  if (text.includes("draft")) out.push("notice text saved");
  if (changed("register_at")) out.push("register details saved");
  if (changed("needs_reassessment") && after.needs_reassessment) out.push("needs a new assessment");
  if (changed("owner_id")) out.push("owner changed");
  if (changed("review_note") && after.review_note) out.push(`note: “${after.review_note}”`);
  if (changed("sent_without_approval") && after.sent_without_approval) out.push(`sent without approval: “${after.sent_without_approval}”`);
  if (changed("completed_at") && after.completed_at) out.push("ticked done");
  if (changed("done_note") && after.done_note) out.push(`note: “${after.done_note}”`);
  if (changed("revoked_at") && after.revoked_at) out.push("cancelled");
  if (changed("accepted_at") && after.accepted_at) out.push("accepted");
  return out;
}

/** "Changed a user · role Staff → Compliance Officer" */
export function auditText(r: AuditRow): { what: string; extra: string } {
  const before = r.details?.before ?? {}, after = r.details?.after ?? {};
  let what = describeChange(r.table_name, r.action);
  let extra = "";
  if (r.table_name === "decisions" && r.action === "insert") {
    what = "Recorded a decision";
    extra = after.notify_commissioner ? (after.notify_subjects ? "notify the Commissioner and the people affected" : "notify the Commissioner only") : "register only";
  } else if (r.table_name === "notifications" && r.action === "insert") {
    what = "Started a notice";
  } else if (r.table_name === "invitations" && r.action === "insert") {
    what = "Invited a person";
    extra = `${after.email ?? ""} as ${ROLE_LABEL[after.role as Role] ?? after.role}`;
  } else if (r.table_name === "reports" && r.action === "insert") {
    what = "Prepared a report";
  } else if (r.action === "update") {
    extra = changes(r.table_name, before, after).slice(0, 3).join(" · ");
    if (r.table_name === "reports" && after.status) what = `Report ${STATUS[String(after.status)] === "approved" ? "approved" : after.status === "returned" ? "sent back" : "updated"}`;
  } else if (r.table_name === "assessments" && r.action === "insert") {
    what = "Assessed a rule";
  }
  if (r.table_name === "decisions" && after.reason && r.action === "insert") extra += ` · “${String(after.reason).slice(0, 120)}”`;
  return { what, extra: extra.trim().replace(/^· /, "") };
}

/** The incident or data set an entry belongs to, when the row says so. */
export function aboutIds(r: AuditRow): { incident?: string; dataSet?: string; person?: string; report?: string } {
  const d = { ...(r.details?.before ?? {}), ...(r.details?.after ?? {}) } as Record<string, unknown>;
  if (r.table_name === "incidents") return { incident: r.record_id };
  if (typeof d.incident_id === "string") return { incident: d.incident_id };
  if (r.table_name === "data_sets") return { dataSet: r.record_id };
  if (typeof d.data_set_id === "string") return { dataSet: d.data_set_id };
  if (r.table_name === "profiles") return { person: r.record_id };
  if (r.table_name === "reports") return { report: r.record_id };
  return {};
}
