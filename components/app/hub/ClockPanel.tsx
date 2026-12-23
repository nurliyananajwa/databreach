import ClockRing, { type RingTone } from "./ClockRing";
import { klDateTime, timeLeft } from "@/lib/incidents";
import type { Deadline } from "./ClockExplorer";

// The right-hand side of a console: the 72-hour ring and, beside it, the
// deadlines that go with it, each said once. Home and the incident page share it.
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

export default function ClockPanel({ clock, title, rows }: {
  clock: { tone: RingTone; used: number; big: string; small: string; label: string };
  title: string; rows: DlRow[];
}) {
  return (
    <div className="cpanel">
      <ClockRing {...clock} size={164} />
      <div className="cpanel-rows">
        <p className="cpanel-h">{title}</p>
        <dl>
          {rows.map((r) => (
            <div key={r.key} className={r.tone || undefined}>
              <dt><span className="mono">{r.span}</span>{r.name}</dt>
              <dd>{r.state && <b>{r.state}</b>}{r.line && <small>{r.line}</small>}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
