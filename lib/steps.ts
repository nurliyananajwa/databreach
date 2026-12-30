// The four steps of every breach response. Home, the incident page, My reports
// and the tour all use this one list, so a breach is always described the same way.
export const BREACH_STEPS = [
  { short: "Confirm", label: "Confirm what was exposed" },
  { short: "Assess", label: "Assess the harm" },
  { short: "Decide", label: "Record the decision" },
  { short: "Notify", label: "Send the notices" },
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
/** `peopleDue`: the notice to the people affected is still to send (its
 *  deadline is open). The status moves on when the Commissioner is told,
 *  but step 4 lasts until every notice the decision asks for is sent. */
export function stepOf(status: string, noNotice = false, redo?: 1 | 2, peopleDue = false): number {
  const base = peopleDue && status !== "closed" ? Math.min(3, baseStep(status, noNotice)) : baseStep(status, noNotice);
  return redo === undefined ? base : Math.min(base, redo);
}

/** True while the deadline for the notice to the people affected is open. */
export const peopleNoticeDue = (deadlines: { type: string; status: string }[] | null | undefined) =>
  Boolean(deadlines?.some((d) => d.type === "subjects_7d" && d.status === "open"));

function baseStep(status: string, noNotice: boolean): number {
  switch (status) {
    case "reported": return 0;
    case "assessing": return 1;
    case "decided": return noNotice ? 4 : 3;
    default: return 4; // notified, follow_up, closed
  }
}

// What the person who reported a breach is told about it, in plain words: one
// sentence for Staff Home and My reports, from the step it is on (stepOf, with
// noNotice and redo already applied) and whether it is closed.
export function staffNow(step: number, closed: boolean, noNotice: boolean): string {
  if (closed) return "Closed. Nothing more to do.";
  switch (step) {
    case 0: return "The Compliance Officer is checking what was exposed.";
    case 1: return "The Compliance Officer is assessing the harm.";
    case 2: return "The Compliance Officer is deciding who must be told.";
    case 3: return "The notices are being sent.";
    default: return noNotice ? "No one must be told. The Compliance Officer will close it." : "The Commissioner has been told. The Compliance Officer is handling any other notice and the follow-up.";
  }
}
