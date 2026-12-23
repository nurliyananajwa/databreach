// The four steps of every breach response. Home, the incident page, My reports
// and the tour all use this one list, so a breach is always described the same way.
export const BREACH_STEPS = [
  { short: "Confirm", label: "Confirm what was exposed" },
  { short: "Assess", label: "Assess the harm" },
  { short: "Decide", label: "Record the decision" },
  { short: "Notify", label: "Notify" },
] as const;

// Which step an incident is on, from its status: 0 to 3, or 4 when all four are done.
// "assessing" is set once the exposed data is confirmed; "decided" once a decision
// is recorded, so the notices are next.
// noNotice: the current decision says nobody needs to be told, so once decided
// there is nothing left to do in Notify.
// Reports whose current decision needs no notice, from my_report_steps()
// (migration 19). Until that migration is run the call fails; then this is
// empty and staff pages just show Notify as before.
export function noNoticeIds(r: { data: unknown; error: unknown }): Set<string> {
  if (r.error) return new Set();
  return new Set(((r.data ?? []) as { incident_id: string; no_notice: boolean }[]).filter((x) => x.no_notice).map((x) => x.incident_id));
}

// redo: the current decision is out of date (as on the incident page), so the
// incident is back at Assess (1, the facts changed and it must be assessed
// again) or Decide (2, a newer assessment has no decision yet).
export function stepOf(status: string, noNotice = false, redo?: 1 | 2): number {
  const base = baseStep(status, noNotice);
  return redo === undefined ? base : Math.min(base, redo);
}

function baseStep(status: string, noNotice: boolean): number {
  switch (status) {
    case "reported": return 0;
    case "assessing": return 1;
    case "decided": return noNotice ? 4 : 3;
    default: return 4; // notified, follow_up, closed
  }
}
