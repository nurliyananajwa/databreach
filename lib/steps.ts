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
export function stepOf(status: string, noNotice = false): number {
  switch (status) {
    case "reported": return 0;
    case "assessing": return 1;
    case "decided": return noNotice ? 4 : 3;
    default: return 4; // notified, follow_up, closed
  }
}
