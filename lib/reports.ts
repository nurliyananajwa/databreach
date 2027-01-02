// Reports (Sprint 5): incidents by type, stage and month for a chosen period.
// Built from breach_register(), so the numbers always match the register.
import { KIND_GROUP, KIND_GROUPS, type KindGroup } from "./kinds";
import { INCIDENT_TYPES, STATUS_LABEL, TYPE_LABEL, type IncidentType } from "./incidents";
import { isUndecided, toldLate, type RegisterRow } from "./register";

export const STAGES = ["reported", "assessing", "decided", "notified", "follow_up", "closed"] as const;
export type Stage = (typeof STAGES)[number];

export type ReportFilters = { from: string; to: string; type: IncidentType | ""; stage: Stage | ""; rangeLimited?: boolean };

const MONTH = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/;
const monthIndex = (key: string) => { const [y, m] = key.split("-").map(Number); return y * 12 + m - 1; };
const monthKey = (index: number) => `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, "0")}`;
const klMonth = (iso: string) => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "Asia/Kuala_Lumpur" }).format(new Date(iso)).slice(0, 7);

/** The two periods offered by name on the Reports page (Malaysian time). The
 *  last 12 months include the current one; they are what the page opens on, so
 *  it is not nearly empty every January. */
export function namedPeriods(now = new Date()) {
  const to = klMonth(now.toISOString());
  return [
    { label: "Last 12 months", from: monthKey(monthIndex(to) - 11), to },
    { label: "This year", from: `${to.slice(0, 4)}-01`, to },
  ];
}

/** Default: the last 12 months, or the 12 months up to `to` when only that is given. */
export function readReportFilters(sp: Record<string, string | undefined>, now = new Date()): ReportFilters {
  const thisMonth = klMonth(now.toISOString());
  let to = MONTH.test(sp.to ?? "") ? sp.to! : thisMonth;
  let from = MONTH.test(sp.from ?? "") ? sp.from! : monthKey(monthIndex(to) - 11);
  if (from > to) [from, to] = [to, from];
  // Match the saved-report limit; never include rows outside the chart period.
  const rangeLimited = monthIndex(to) - monthIndex(from) >= 36;
  if (rangeLimited) from = monthKey(monthIndex(to) - 35);
  const type = sp.type && Object.hasOwn(TYPE_LABEL, sp.type) ? (sp.type as IncidentType) : "";
  const stage = STAGES.includes(sp.stage as Stage) ? (sp.stage as Stage) : "";
  return { from, to, type, stage, rangeLimited };
}

export function inReport(rows: RegisterRow[], f: ReportFilters) {
  return rows.filter((r) => {
    const m = klMonth(r.aware_at);
    return m >= f.from && m <= f.to && (!f.type || r.incident_type === f.type) && (!f.stage || r.status === f.stage);
  });
}

/** Every month from `from` to `to`, e.g. ["2026-01", …]. At most 36. */
export function months(from: string, to: string) {
  const out: string[] = [];
  let [y, m] = from.split("-").map(Number);
  while (out.length < 36) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    out.push(key);
    if (key >= to) break;
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}
export const monthLabel = (key: string, withYear = false) =>
  new Intl.DateTimeFormat("en-MY", { month: "short", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" }).format(new Date(`${key}-01T00:00:00Z`));

export function impactEstimate(rows: RegisterRow[]) {
  const known = rows.filter((row) => row.individuals_affected != null);
  const pending = rows.length - known.length;
  const people = known.reduce((sum, row) => sum + row.individuals_affected!, 0);
  const pendingLabel = pending ? `Estimate pending for ${pending} incident${pending === 1 ? "" : "s"}` : "";
  return { people, pendingLabel, allPending: pending > 0 && known.length === 0 };
}

export function summarise(rows: RegisterRow[], f: ReportFilters) {
  const ms = months(f.from, f.to);
  const byMonth = ms.map((k) => rows.filter((r) => klMonth(r.aware_at) === k).length);
  // each month split by kind of breach, for the same columns as Home
  const byMonthKind = ms.map((k) => { const inM = rows.filter((r) => klMonth(r.aware_at) === k); return Object.fromEntries(KIND_GROUPS.map((g) => [g.key, inM.filter((r) => (KIND_GROUP[r.incident_type] ?? "other") === g.key).length])) as Record<KindGroup, number>; });
  const byType = INCIDENT_TYPES.map((t) => ({ type: t, label: TYPE_LABEL[t], n: rows.filter((r) => r.incident_type === t).length }));
  const byStage = STAGES.map((s) => ({ stage: s, label: STATUS_LABEL[s], n: rows.filter((r) => r.status === s).length }));
  // the "type and status" table the supervisor asked for
  // every type is listed (zeros too), so the table lines up with the type chart
  const matrix = INCIDENT_TYPES.map((t) => ({ type: t, label: TYPE_LABEL[t], cells: STAGES.map((s) => rows.filter((r) => r.incident_type === t && r.status === s).length) }));
  const needed = rows.filter((r) => r.decision_current && r.decision !== "Register only");
  const told = rows.filter((r) => r.commissioner_sent_at);
  return {
    months: ms, byMonth, byMonthKind, byType, byStage, matrix,
    total: rows.length,
    open: rows.filter((r) => r.status !== "closed").length,
    ...impactEstimate(rows),
    undecided: rows.filter(isUndecided).length,
    sensitive: rows.filter((r) => r.sensitive).length,
    needed: needed.length,
    onTime: told.filter((r) => !toldLate(r)).length,
    late: told.filter(toldLate).length,
    notYet: needed.filter((r) => !r.commissioner_sent_at).length,
    registerOnly: rows.filter((r) => r.decision_current && r.decision === "Register only").length,
  };
}
export type Summary = ReturnType<typeof summarise>;

export function periodText(f: ReportFilters) {
  const a = monthLabel(f.from, true), b = monthLabel(f.to, true);
  return a === b ? a : `${a} to ${b}`;
}
export function filterText(f: ReportFilters) {
  return [periodText(f), f.type && TYPE_LABEL[f.type], f.stage && STATUS_LABEL[f.stage]].filter(Boolean).join(" · ");
}
export function reportQuery(f: ReportFilters) {
  const p = new URLSearchParams({ from: f.from, to: f.to });
  if (f.type) p.set("type", f.type);
  if (f.stage) p.set("stage", f.stage);
  return `?${p}`;
}
