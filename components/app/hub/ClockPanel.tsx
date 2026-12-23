import { klDateTime, timeLeft } from "@/lib/incidents";
import type { Deadline } from "./ClockExplorer";

// An incident's deadlines as rows, each said once. Home and the incident page share them.
export type DlRow = { key: string; span: string; name: string; state: string; tone?: "late" | "warn" | "ok" | ""; line: string };

const kl = (iso: string) => klDateTime.format(new Date(iso));
const KINDS = [["commissioner_72h", "72 h", "Commissioner"], ["subjects_7d", "7 days", "People affected"], ["followup_30d", "30 days", "Further information"]] as const;

/** An incident's three deadlines as rows. The 72-hour one says "Running" or
 *  "Overdue" because the ring beside it already gives the time. */
export function deadlineRows(ds: Deadline[], now: number): DlRow[] {
  return KINDS.map(([t, span, name]) => {
    const d = ds.find((x) => x.type === t);
    const base = { key: t, span, name };
    if (!d) return { ...base, state: "Not set", line: "" };
    if (d.status === "not_required") return { ...base, state: "Not needed", line: "The decision says no notice" };
    if (d.status === "met") return { ...base, state: "Sent", tone: "ok", line: kl(d.met_at ?? d.due_at) };
    if (d.status === "missed") return { ...base, state: "Sent late", tone: "late", line: kl(d.met_at ?? d.due_at) };
    if (d.provisional) return { ...base, state: "Not started", line: "Starts when the Commissioner notice is sent" };
    const left = timeLeft(d.due_at, now);
    const soon = new Date(d.due_at).getTime() - now < 864e5;
    const state = t === "commissioner_72h" ? (left.overdue ? "Overdue" : "Running") : left.text;
    return { ...base, state, tone: left.overdue ? "late" : soon ? "warn" : "", line: `${left.overdue ? "Was due" : "Due"} ${kl(d.due_at)}` };
  });
}
