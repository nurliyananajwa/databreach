import Link from "next/link";
import Icon, { type IconName } from "./icons";
import type { Deadline } from "./ClockExplorer";
import { timeLeft } from "@/lib/incidents";

// The deadline timeline: one row per incident (Home) or per deadline (an
// incident), one column per day in Malaysian time, a coloured bar for each
// legal deadline and a dashed line for now. Blue = 72 hours to the
// Commissioner, purple = 7 days to the people affected, green = 30 days for
// further information, coral = overdue, dashed = not started yet.

const H = 3.6e6, DAY = 24 * H, KL = 8 * H;
/** Day number in Malaysian time (UTC+8, no daylight saving). */
const klDay = (ms: number) => Math.floor((ms + KL) / DAY);
const wd = new Intl.DateTimeFormat("en-MY", { weekday: "short", timeZone: "Asia/Kuala_Lumpur" });
const dm = new Intl.DateTimeFormat("en-MY", { day: "numeric", timeZone: "Asia/Kuala_Lumpur" });
const range = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", timeZone: "Asia/Kuala_Lumpur" });
const short = new Intl.DateTimeFormat("en-MY", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kuala_Lumpur" });

export type Tone = "run" | "seven" | "thirty" | "late" | "ok" | "wait";
export type Bar = { from: number; to: number; tone: Tone; icon: IconName; label: string; tag?: string };
export type Row = { key: string; head: React.ReactNode; href?: string; bars: Bar[] };

const KIND: Record<string, { tone: Tone; icon: IconName; name: string; days: number }> = {
  commissioner_72h: { tone: "run", icon: "clock", name: "Commissioner", days: 3 },
  subjects_7d: { tone: "seven", icon: "users", name: "People affected", days: 7 },
  followup_30d: { tone: "thirty", icon: "mail", name: "Extra information", days: 30 },
};

/** The bars for one deadline: its window, and the overdue stretch after it. */
export function barsFor(d: Deadline, now: number, opts: { long?: boolean } = {}): Bar[] {
  const k = KIND[d.type]; if (!k) return [];
  const due = new Date(d.due_at).getTime();
  const opened = due - k.days * DAY; // the window opens 72 h, 7 or 30 days before it closes
  const name = opts.long ? `${k.name} · ` : "";
  if (d.provisional) return [{ from: now + DAY, to: now + 4 * DAY, tone: "wait", icon: k.icon, label: "Not started" }];
  if (d.status === "met") return [{ from: opened, to: new Date(d.met_at ?? d.due_at).getTime(), tone: "ok", icon: "check", label: `${name}done ${short.format(new Date(d.met_at ?? d.due_at))}`, tag: "Done" }];
  if (d.status === "not_required") return [];
  const left = timeLeft(d.due_at, now);
  if (left.overdue) return [
    { from: opened, to: due, tone: k.tone, icon: k.icon, label: opts.long ? `${k.name}` : "" },
    { from: due + 1, to: now, tone: "late", icon: "alert", label: `${name}was due ${short.format(new Date(due))}`, tag: left.text },
  ];
  // A 72-hour bar is only three days wide: the time left says it all.
  return [{ from: opened, to: due, tone: k.tone, icon: k.icon, label: k.days > 3 || opts.long ? `${name}due ${short.format(new Date(due))}` : "", tag: left.text }];
}

export default function DeadlineTimeline({ rows, start, days, now, labelWidth = 250 }: { rows: Row[]; start: number; days: number; now: number; labelWidth?: number }) {
  const d0 = klDay(start);
  const cols = Array.from({ length: days }, (_, k) => (d0 + k) * DAY - KL + 12 * H);
  const today = klDay(now) - d0;
  const col = (ms: number) => klDay(ms) - d0 + 2;
  const nowFrac = ((now + KL) % DAY) / DAY;
  return (
    <div className="tl-scroll">
      <div className="tl-grid" style={{ ["--n" as string]: days, ["--lbl" as string]: `${labelWidth}px` }}>
        <div aria-hidden="true" />
        {cols.map((ms, k) => (
          <div key={k} className={`tl-dh${k === today ? " today" : ""}`} style={{ gridRow: 1, gridColumn: k + 2 }} aria-hidden="true">
            {wd.format(new Date(ms))}<b>{dm.format(new Date(ms))}</b>
          </div>
        ))}
        {rows.map((r, i) => {
          const row = i + 2;
          return [
            <div key={r.key + "h"} className="tl-lbl" style={{ gridRow: row, gridColumn: 1 }}>
              {r.href ? <Link href={r.href}>{r.head}</Link> : r.head}
            </div>,
            ...cols.map((_, k) => <div key={r.key + k} className="tl-c" style={{ gridRow: row, gridColumn: k + 2 }} aria-hidden="true" />),
            ...r.bars.map((b, j) => {
              // A bar never shares a day column with the bar before it in the row.
              const prev = j > 0 ? col(r.bars[j - 1].to) : 0;
              const a = Math.max(col(b.from), prev + 1), z = Math.max(col(b.to), a);
              if (z < 2 || a > days + 1) return null;
              const from = Math.max(a, 2), to = Math.min(z, days + 1);
              const cls = `tl-bar ${b.tone}${a < 2 ? " from-left" : ""}${z > days + 1 ? " to-right" : ""}`;
              return (
                <div key={r.key + "b" + j} className={cls} style={{ gridRow: row, gridColumn: `${from} / ${to + 1}` }}>
                  {(to - from >= 1 || !b.tag) && <span className="ic"><Icon name={b.icon} /></span>}
                  {b.label && to - from >= 4 && <span className="t">{b.label}</span>}
                  {b.tag && <span className="tag">{b.tag}</span>}
                </div>
              );
            }),
          ];
        })}
        {today >= 0 && today < days && <div className="tl-now" style={{ gridRow: `1 / ${rows.length + 2}`, gridColumn: today + 2, ["--x" as string]: `${Math.round(nowFrac * 100)}%` }} aria-hidden="true" />}
      </div>
    </div>
  );
}

export function rangeText(start: number, days: number) {
  return `${range.format(new Date(start))} – ${range.format(new Date(start + (days - 1) * DAY))}`;
}

export const Legend = () => (
  <div className="tl-legend" aria-hidden="true">
    <span><i className="run" />Commissioner, 72 hours</span><span><i className="seven" />People affected, 7 days</span>
    <span><i className="thirty" />Extra information, 30 days</span><span><i className="late" />Overdue</span><span><i className="wait" />Not started</span>
  </div>
);
