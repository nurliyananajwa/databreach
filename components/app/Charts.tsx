// The app's charts (Home first, then Incidents), each saying something specific rather than drawing 1s and
// 0s: the open breaches themselves with a small time ring each, one glass
// gauge for notices sent within 72 hours, and breaches per month split by
// kind. One main colour family; rose only for what is late.
//
// Plots are laid out in percentages and every label is HTML, so the charts
// fill the height of their box and nothing stretches.

import "./charts.css";
import type { RingTone } from "@/components/app/hub/ClockRing";

/** A small time ring: the arc is the share of the time limit used. */
export function MiniRing({ share, tone, text }: { share: number; tone: RingTone; text: string }) {
  const r = 17, c = 2 * Math.PI * r;
  const f = tone === "late" || tone === "done" ? 1 : tone === "idle" ? 0 : Math.max(0.04, Math.min(1, share));
  return (
    <span className={`hc-ring ${tone}`} aria-hidden="true">
      <svg viewBox="0 0 44 44">
        <circle className="tr" cx="22" cy="22" r={r} />
        {f > 0 && <circle className="ar" cx="22" cy="22" r={r} strokeDasharray={`${f * c} ${c}`} transform="rotate(-90 22 22)" />}
      </svg>
      <b className={text.length > 3 ? "long" : undefined}>{text}</b>
    </span>
  );
}

export type BreachRow = { id: string; code: string; title: string; step: string; tone: RingTone; share: number; short: string; time: string;
  /** a third line: who reported it and what comes next */
  detail?: string;
  /** 0 to 3 for the step it is on, 4 when all four are done: drawn as a small track */
  at?: number };
/** The open breaches by name, most urgent first, each with its ring and step.
 *  `rows` holds up to four; the box shows as many as fit its height (a
 *  container query in charts.css), and the "and N more" line that matches
 *  that number, so no row is ever cut off. */
export function BreachList({ rows, total, lead }: { rows: BreachRow[]; total: number; lead?: string }) {
  return (
    <div className="hc-list">
      {lead && <p className="hc-l-cap">{lead}</p>}
      <ul>
        {rows.map((r) => (
          <li key={r.id} className={r.tone}>
            <MiniRing share={r.share} tone={r.tone} text={r.short} />
            <span className="hc-l-what"><span>{r.title}</span><small><b>{r.code}</b>{r.detail ? null : <> · {r.step}</>} · <em>{r.time}</em></small>{r.detail && <small className="hc-l-detail">{r.step} · {r.detail}</small>}</span>
            {r.at !== undefined && <span className="hc-l-track" aria-hidden="true">{[0, 1, 2, 3].map((k) => <i key={k} className={k < r.at! ? "done" : k === r.at ? "now" : undefined} />)}</span>}
          </li>
        ))}
      </ul>
      {rows.map((_, k) => total > k + 1 && <p key={k} className="hc-l-more" data-shown={k + 1}>and {total - k - 1} more open</p>)}
    </div>
  );
}

/** One glass half gauge: the share of notices sent within 72 hours. */
export function Gauge({ value, label }: { value: number | null; label: string }) {
  // a 180-degree arc from left to right, drawn as one path
  const R = 80, cx = 100, cy = 96, len = Math.PI * R;
  const arc = `M ${cx - R} ${cy} A ${R} ${R} 0 0 1 ${cx + R} ${cy}`;
  const f = value == null ? 0 : Math.max(0, Math.min(1, value / 100));
  const a = Math.PI * (1 - f), tip = { x: cx + R * Math.cos(a), y: cy - R * Math.sin(a) };
  return (
    <div className="hc-gauge" role="img" aria-label={label}>
      <svg viewBox="0 0 200 112" aria-hidden="true">
        <defs>
          <linearGradient id="hg-arc" x1="0" x2="1"><stop offset="0" stopColor="#7fa2fb" /><stop offset="1" stopColor="#2250c9" /></linearGradient>
          <linearGradient id="hg-shine" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".7" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /></linearGradient>
        </defs>
        <path d={arc} className="hg-track" />
        {f > 0 && <path d={arc} className="hg-arc" strokeDasharray={`${f * len} ${len}`} />}
        <path d={arc} className="hg-shine" />
        {f > 0 && <circle cx={tip.x} cy={tip.y} r="7.5" className="hg-tip" />}
      </svg>
      <span className="hc-g-c"><b>{value == null ? "None" : `${value}%`}</b><small>{value == null ? "no notice due yet" : "sent within 72 hours"}</small></span>
    </div>
  );
}

/** Commissioner notices as a ring: on time, late, and overdue now. */
export function NoticeRing({ onTime, late, overdue }: { onTime: number; late: number; overdue: number }) {
  const all = onTime + late + overdue;
  const parts = [{ k: "ok", n: onTime }, { k: "lt", n: late }, { k: "od", n: overdue }].filter((p) => p.n);
  const gap = parts.length > 1 ? 5 : 0; // the round ends need a little room
  return (
    <svg className="hc-told" viewBox="0 0 100 100" role="img" aria-label={all ? `${onTime} of ${all} Commissioner notices sent within 72 hours` : "No Commissioner notice due yet"}>
      <circle className="tr" cx="50" cy="50" r="40" />
      {parts.map((p, i) => {
        const before = parts.slice(0, i).reduce((t, x) => t + x.n, 0) / all * 100;
        return <circle key={p.k} className={p.k} cx="50" cy="50" r="40" pathLength="100" strokeDasharray={`${Math.max(0.5, p.n / all * 100 - gap)} 200`} strokeDashoffset={-before - gap / 2} transform="rotate(-90 50 50)" />;
      })}
      <text x="50" y="50" textAnchor="middle" dominantBaseline="central">{all ? `${onTime}/${all}` : "0"}</text>
    </svg>
  );
}

export type KindMonth = { label: string; now: boolean; n: number; parts: { key: string; n: number }[] };
/** Breaches begun each month, each column split by kind. */
/** `dense` (more than a year of months): thin columns, a label every third
 *  month and the current one, so up to 36 months fit any width. */
export function KindColumns({ months, kinds, dense = false }: { months: KindMonth[]; kinds: { key: string; label: string }[]; dense?: boolean }) {
  const top = Math.max(1, ...months.map((m) => m.n));
  const peak = months.findIndex((m) => m.n === top); // its figure stays when the others are hidden (dense, phone)
  // dense labels: the ends and each January always; every third month only where there is room (class q)
  const isJan = (k: number) => k > 2 && k < months.length - 4 && months[k].label.startsWith("Jan");
  const shown = kinds.filter((k) => months.some((m) => m.parts.some((p) => p.key === k.key && p.n > 0)));
  return (
    <div className={`hc hc-kinds${dense ? " dense" : ""}`} role="img" aria-label={months.map((m) => `${m.label}: ${m.n}${m.n ? ` (${m.parts.filter((p) => p.n).map((p) => `${p.n} ${kinds.find((k) => k.key === p.key)?.label.toLowerCase()}`).join(", ")})` : ""}`).join("; ")}>
      <div className="hc-plot">
        {months.map((m, k) => (
          <span key={m.label} className={`hc-k-col${m.n ? "" : " zero"}${k === peak ? " peak" : ""}`}>
            <span className={`hc-k-stack${m.n ? "" : " zero"}`} style={{ height: m.n ? `${(m.n / top) * 84}%` : 0 }}>
              {m.n > 0 && <b>{m.n}</b>}
              {m.parts.filter((p) => p.n > 0).map((p) => <i key={p.key} className={p.key} style={{ flexGrow: p.n }} />)}
            </span>
            {m.n === 0 && <small aria-hidden="true">0</small>}
          </span>
        ))}
      </div>
      <div className="hc-xs">{months.map((m, k) => {
        const end = k === 0 || k === months.length - 1;
        const jan = isJan(k);
        const quarter = k % 3 === 0 && k < months.length - 3 && !isJan(k - 1) && !isJan(k + 1);
        const label = !dense || end || jan || quarter ? m.label : "";
        const cls = [m.now && "now", dense && quarter && !end && !jan && "q"].filter(Boolean).join(" ");
        return <small key={m.label} className={cls || undefined}>{label}</small>;
      })}</div>
      {shown.length > 0 && <ul className="hc-k-key">{shown.map((k) => <li key={k.key}><i className={k.key} />{k.label}<b>{months.reduce((t, m) => t + (m.parts.find((p) => p.key === k.key)?.n ?? 0), 0)}</b></li>)}</ul>}
    </div>
  );
}
