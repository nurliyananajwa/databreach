import type { Deadline } from "@/components/app/hub/ClockExplorer";
import { klDateTime } from "@/lib/incidents";

// The story of one breach as a single path: from when the business became
// aware, past the 72-hour limit, to now, with the later duties ahead. Only
// real dates are placed on it. A duty whose clock has not started (it starts
// when the Commissioner is told) sits at the end, marked "not started".
// Points are evenly spaced; each stretch is labelled with how long it is, so
// a 72-hour stretch and a 22-day one can both be read.

type Point = { key: string; t: number | null; title: string; sub: string; kind: "past" | "now" | "ahead" | "done" | "late" | "wait" };
type Stretch = "past" | "over" | "warn" | "next" | "ahead" | "wait";

const H = 3.6e6;
const span = (ms: number) => { const h = Math.round(Math.abs(ms) / H); return h >= 96 ? `${Math.round(h / 24)} days` : h >= 1 ? `${h} h` : "under 1 h"; };
const at = (t: number) => klDateTime.format(new Date(t));
const NAME: Record<string, string> = { subjects_7d: "People affected told", followup_30d: "Further information" };

export default function BreachPath({ awareAt, deadlines, now }: { awareAt: string | null; deadlines: Deadline[]; now: number }) {
  const known: Point[] = [];
  const later: Point[] = [];
  const c = deadlines.find((x) => x.type === "commissioner_72h");
  const limit = c ? new Date(c.due_at).getTime() : null;
  const told = c?.met_at ? new Date(c.met_at).getTime() : null;

  if (awareAt) known.push({ key: "aware", t: new Date(awareAt).getTime(), title: "Became aware", sub: at(new Date(awareAt).getTime()), kind: "past" });
  if (limit != null && !(told != null && told <= limit)) known.push({ key: "limit", t: limit, title: "72-hour limit", sub: at(limit), kind: limit < now ? "late" : "ahead" });
  if (told != null) known.push({ key: "told", t: told, title: told <= (limit ?? told) ? "Commissioner told in time" : "Commissioner told late", sub: at(told), kind: "done" });
  for (const type of ["subjects_7d", "followup_30d"]) {
    const x = deadlines.find((y) => y.type === type);
    if (!x) continue;
    if (x.status === "not_required") later.push({ key: type, t: null, title: NAME[type], sub: "Not needed", kind: "wait" });
    else if (x.met_at) known.push({ key: type, t: new Date(x.met_at).getTime(), title: NAME[type], sub: at(new Date(x.met_at).getTime()), kind: "done" });
    else if (x.provisional) later.push({ key: type, t: null, title: type === "subjects_7d" ? "People affected" : NAME[type], sub: "Not started", kind: "wait" });
    else known.push({ key: type, t: new Date(x.due_at).getTime(), title: `${type === "subjects_7d" ? "People affected" : "Further information"} due`, sub: at(new Date(x.due_at).getTime()), kind: new Date(x.due_at).getTime() < now ? "late" : "ahead" });
  }
  known.push({ key: "now", t: now, title: "Now", sub: "", kind: "now" });
  known.sort((a, b) => a.t! - b.t!);
  const points = [...known, ...later];
  const n = points.length;
  const x = (k: number) => (n === 1 ? 50 : (k / (n - 1)) * 100);

  // How each stretch between two points reads.
  const overEnd = told ?? now;
  const stretch = (a: Point, b: Point): { tone: Stretch; label: string } => {
    if (a.t == null || b.t == null) return { tone: "wait", label: "" };
    const label = span(b.t - a.t);
    if (b.t <= now) return { tone: limit != null && a.t >= limit && b.t <= overEnd ? "over" : "past", label };
    if (a.key === "now") return { tone: b.t - now < 24 * H ? "warn" : "next", label: `${label} left` };
    return { tone: "ahead", label };
  };

  // the headline at the "now" pin
  const due = deadlines.filter((y) => y.status === "open" && !y.provisional).sort((p, q) => p.due_at.localeCompare(q.due_at))[0];
  const dueMs = due ? new Date(due.due_at).getTime() - now : null;
  const head = dueMs == null ? { tone: "ok", text: "Nothing due" } : dueMs < 0 ? { tone: "late", text: `${span(dueMs)} overdue` } : { tone: dueMs < 24 * H ? "warn" : "run", text: `${span(dueMs)} left` };
  const nowK = points.findIndex((p) => p.key === "now");

  return (
    <div className="bp" role="img" aria-label={points.map((p) => p.key === "now" ? `Now: ${head.text}` : `${p.title}${p.sub ? `, ${p.sub}` : ""}`).join("; ")}>
      <div className="bp-head" style={{ left: `${x(nowK)}%` }} data-edge={nowK === 0 ? "start" : nowK === n - 1 ? "end" : undefined}>
        <small>Now</small><b className={head.tone}>{head.text}</b>
      </div>
      <div className="bp-track">
        {points.slice(1).map((b, k) => {
          const s = stretch(points[k], b);
          // the stretches either side of "now" are said by the headline
          const show = s.label && points[k].key !== "now" && b.key !== "now";
          return <span key={b.key} className={`bp-seg ${s.tone}`} style={{ left: `${x(k)}%`, width: `${x(k + 1) - x(k)}%` }}>{show && <em>{s.label}</em>}</span>;
        })}
        {points.map((p, k) => <i key={p.key} className={`bp-dot ${p.kind}`} style={{ left: `${x(k)}%` }} />)}
      </div>
      <ol className="bp-labels">
        {points.map((p, k) => p.key === "now" ? null : (
          <li key={p.key} className={p.kind} style={{ left: `${x(k)}%` }} data-edge={k === 0 ? "start" : k === n - 1 ? "end" : undefined}>
            <b>{p.title}</b><small>{p.sub}</small>
          </li>
        ))}
      </ol>
    </div>
  );
}
