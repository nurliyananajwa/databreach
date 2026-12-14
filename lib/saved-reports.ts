// Saved reports (Sprint 5): a report is prepared by the Compliance Officer and
// approved by a Manager. The database keeps a frozen copy of its data
// (snapshot), so the PDF always shows what was approved.
import { CRITERION_ORDER, STATUS_LABEL, TYPE_LABEL, type CriterionCode, type IncidentType } from "@/lib/incidents";
import { CATEGORY } from "@/lib/inventory";
import { isUndecided, toldLate, type RegisterRow } from "@/lib/register";
import { impactEstimate, STAGES, type ReportFilters } from "@/lib/reports";

export type ReportStatus = "prepared" | "returned" | "approved";
export type SavedReport = {
  id: string; ref_no: string; period_from: string; period_to: string;
  incident_type: IncidentType | null; stage: string | null; recommendations: string;
  status: ReportStatus; review_note: string | null;
  prepared_by: string | null; prepared_at: string; approved_by: string | null; approved_at: string | null;
};
export type Snapshot = {
  taken_at: string; org_name: string; rows: RegisterRow[];
  tasks: { incident_id: string; title: string; assignee: string | null; due_at: string | null; completed_at: string | null }[];
  notices: { incident_id: string; recipient: string; status: string; sent_at: string | null; sent_by: string | null }[];
  criteria: { incident_id: string; code: CriterionCode; result: "met" | "not_met" | "needs_judgement" }[];
  fields: { incident_id: string; name: string; category: keyof typeof CATEGORY; sensitive: boolean }[];
};

export const REPORT_STATUS: Record<ReportStatus, { label: string; tone: string }> = {
  prepared: { label: "Waiting for approval", tone: "blue" },
  returned: { label: "Sent back", tone: "hot" },
  approved: { label: "Approved", tone: "good" },
};

/** Months chosen on the Reports page → the first and last day of the period. */
export function periodDates(f: ReportFilters) {
  const [y, m] = f.to.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${f.from}-01`, to: `${f.to}-${String(last).padStart(2, "0")}` };
}

const longDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const klLong = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });
const klDay = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });
const klAt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });
export const dateLong = (d: string) => longDay.format(new Date(`${d.slice(0, 10)}T00:00:00Z`));
export const whenLong = (iso: string) => klLong.format(new Date(iso));
export const day = (iso: string) => klDay.format(new Date(iso));
export const at = (iso: string) => klAt.format(new Date(iso)).replace(",", "");

export const periodLong = (r: Pick<SavedReport, "period_from" | "period_to">) => `${dateLong(r.period_from)} to ${dateLong(r.period_to)}`;
export const scopeText = (r: Pick<SavedReport, "incident_type" | "stage">) =>
  `${r.incident_type ? TYPE_LABEL[r.incident_type] : "All incident types"}, ${r.stage ? `stage: ${STATUS_LABEL[r.stage] ?? r.stage}` : "all stages"}`;

const H72 = 72 * 3.6e6;
const shortSpan = (ms: number) => {
  const h = Math.max(1, Math.floor(ms / 3.6e6)), d = Math.round(h / 24);
  return h < 24 ? `${h} hour${h === 1 ? "" : "s"}` : `${d} day${d === 1 ? "" : "s"}`;
};
const longSpan = (ms: number) => {
  const h = Math.floor(ms / 3.6e6), d = Math.floor(h / 24), r = h % 24;
  const days = d ? `${d} day${d === 1 ? "" : "s"}` : "", hours = r ? `${r} hour${r === 1 ? "" : "s"}` : "";
  return [days, hours].filter(Boolean).join(" and ") || "under an hour";
};
const span = (ms: number) => {
  const h = Math.floor(ms / 3.6e6);
  return h >= 24 ? `${Math.floor(h / 24)} d ${h % 24} h` : `${h} h`;
};
const words = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const count = (n: number, one: string, many = `${one}s`) => `${n <= 10 ? words[n] : n.toLocaleString("en-MY")} ${n === 1 ? one : many}`;
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const num = (n: number) => (n <= 10 ? words[n].toLowerCase() : n.toLocaleString("en-MY"));
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const joinAnd = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

const needsPeople = (r: RegisterRow) => r.decision_current && !!r.decision?.startsWith("Notify the Commissioner and");
const needsCommissioner = (r: RegisterRow) => r.decision_current && !!r.decision?.startsWith("Notify the Commissioner");

/** Everything the printed report shows, worked out from the frozen snapshot. */
export function buildReport(s: Snapshot, rep: SavedReport) {
  const rows = [...s.rows].sort((a, b) => a.aware_at.localeCompare(b.aware_at)); // oldest first, like a register
  const total = rows.length;
  const open = rows.filter((r) => r.status !== "closed").length;
  const { people, pendingLabel, allPending } = impactEstimate(rows);
  const sensitive = rows.filter((r) => r.sensitive).length;
  const commNeeded = rows.filter(needsCommissioner);
  const told = rows.filter((r) => r.commissioner_sent_at);
  const late = told.filter(toldLate);
  const peopleNeeded = rows.filter(needsPeople);
  const peopleTold = peopleNeeded.filter((r) => r.subjects_sent_at);
  const registerOnly = rows.filter((r) => r.decision_current && r.decision === "Register only").length;
  const undecided = rows.filter(isUndecided).length;
  const outstanding = s.tasks.filter((t) => !t.completed_at).length;

  // ---- executive summary: two or three plain sentences ----
  const dueDay = (iso: string, days: number) => whenLong(new Date(new Date(iso).getTime() + days * 864e5).toISOString());
  const lateBy = (r: RegisterRow) => shortSpan(new Date(r.commissioner_sent_at!).getTime() - new Date(r.aware_at).getTime() - H72);
  const notToldC = commNeeded.filter((r) => !r.commissioner_sent_at);
  const owedPeople = peopleNeeded.filter((r) => !r.subjects_sent_at);
  const sum: string[] = [];
  sum.push(total === 0
    ? `No personal data breaches were recorded between ${dateLong(rep.period_from)} and ${dateLong(rep.period_to)}.`
    : `We recorded ${total} personal data breach${total === 1 ? "" : "es"} between ${dateLong(rep.period_from)} and ${dateLong(rep.period_to)}${people ? `, affecting about ${people.toLocaleString("en-MY")} ${people === 1 ? "person" : "people"}` : pendingLabel ? "" : ", with no people estimated to be affected"}.`);
  if (pendingLabel) sum.push(pendingLabel + ".");
  const issues: string[] = [];
  if (late.length === 1) issues.push(`${late[0].code} was reported to the Commissioner ${lateBy(late[0])} late`);
  else if (late.length > 1) issues.push(`${late.length} breaches were reported to the Commissioner late`);
  if (notToldC.length) issues.push(`${notToldC.map((r) => r.code).join(", ")} ${notToldC.length === 1 ? "has" : "have"} not been reported to the Commissioner yet`);
  if (owedPeople.length === 1 && owedPeople[0].commissioner_sent_at) issues.push(`the people affected by ${owedPeople[0].code} still need to be told, by ${dueDay(owedPeople[0].commissioner_sent_at, 7)}`);
  else if (owedPeople.length) issues.push(`the people affected by ${owedPeople.map((r) => r.code).join(", ")} still need to be told`);
  if (issues.length) sum.push(`${issues.join(", and ").replace(/^./, (c) => c.toUpperCase())}.`);
  else if (commNeeded.length) sum.push("Every required notification was made on time.");
  if (total) sum.push(open ? `${open === total ? (open === 1 ? "It is" : `All ${num(open)} are`) : `${cap(num(open))} ${open === 1 ? "is" : "are"}`} still open.` : "All of them are closed.");

  // ---- findings: only what needs attention ----
  const findings: string[] = [];
  for (const r of late) findings.push(`${r.code} was reported to the Commissioner ${lateBy(r)} late.${r.delay_reason ? ` Reason given: “${r.delay_reason}”` : " No reason was recorded."}`);
  for (const r of notToldC) findings.push(`${r.code} has not been reported to the Commissioner. It was due on ${at(new Date(new Date(r.aware_at).getTime() + H72).toISOString())}.`);
  for (const r of owedPeople) {
    const sens = s.fields.filter((f) => f.incident_id === r.incident_id && f.sensitive).map((f) => lower(f.name));
    findings.push(`The people affected by ${r.code} have not been told yet${sens.length ? ` (sensitive data: ${sens.join(", ")})` : ""}.${r.commissioner_sent_at ? ` They must be told by ${dueDay(r.commissioner_sent_at, 7)}.` : ""}`);
  }

  // ---- timeline ----
  const timeline = rows.map((r) => {
    const aware = new Date(r.aware_at).getTime();
    if (!r.decision_current) return { r, note: "Not decided yet: still being assessed" };
    if (r.decision === "Register only") return { r, note: "Not needed: recorded in the register only" };
    return {
      r, sent: r.commissioner_sent_at ? at(r.commissioner_sent_at) : null,
      late: r.commissioner_sent_at ? toldLate(r) : new Date(s.taken_at).getTime() > aware + H72,
      result: r.commissioner_sent_at ? (toldLate(r) ? `${lateBy(r)} late` : "On time")
        : `Not yet, due ${at(new Date(aware + H72).toISOString())}`,
      people: !needsPeople(r) ? "Not needed"
        : r.subjects_sent_at ? day(r.subjects_sent_at)
        : r.commissioner_sent_at ? `Not yet, due ${day(new Date(new Date(r.commissioner_sent_at).getTime() + 7 * 864e5).toISOString())}` : "Not yet",
    };
  });

  // ---- type and stage: only types that happened ----
  const types = [...new Set(rows.map((r) => r.incident_type))].sort((a, b) => TYPE_LABEL[a].localeCompare(TYPE_LABEL[b]));
  const matrix = types.map((t) => ({ label: TYPE_LABEL[t] ?? t, cells: STAGES.map((st) => rows.filter((r) => r.incident_type === t && r.status === st).length) }));
  const stageTotals = STAGES.map((st) => rows.filter((r) => r.status === st).length);
  const otherTypes = Object.keys(TYPE_LABEL).length - types.length;

  // ---- personal data affected, by category ----
  const data = (Object.keys(CATEGORY) as (keyof typeof CATEGORY)[]).map((c) => {
    const fs = s.fields.filter((f) => f.category === c);
    return { label: CATEGORY[c].label, names: [...new Set(fs.map((f) => f.name))].sort(), breaches: new Set(fs.map((f) => f.incident_id)).size };
  }).filter((x) => x.breaches);

  // ---- actions ----
  const code = new Map(rows.map((r) => [r.incident_id, r.code]));
  const actions = s.tasks.map((t) => ({ ...t, code: code.get(t.incident_id) ?? "" }))
    .sort((a, b) => a.code.localeCompare(b.code) || (a.due_at ?? "9").localeCompare(b.due_at ?? "9"));

  // ---- appendix B: the six criteria ----
  const assessment = rows.map((r) => ({
    r, cells: CRITERION_ORDER.map((c) => s.criteria.find((x) => x.incident_id === r.incident_id && x.code === c)?.result ?? null),
  }));

  return {
    rows, summary: sum.join(" "), findings, timeline, matrix, stageTotals, otherTypes, data, actions, assessment,
    figures: { total, open, people, pendingLabel, allPending, undecided, sensitive, onTime: told.length - late.length, late: late.length, peopleNeeded: peopleNeeded.length, peopleTold: peopleTold.length, registerOnly, commNeeded: commNeeded.length },
  };
}
