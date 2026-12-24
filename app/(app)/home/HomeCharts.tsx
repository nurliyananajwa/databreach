// Home's charts: three familiar kinds (an area line, slim columns, one
// breakdown bar), each answering one plain question. One main colour (blue),
// rose only for what is late.
//
// The charts fill whatever height their panel has: the plot area is
// positioned in percentages, the line and area are an SVG stretched to it
// (strokes keep their width), and every label and dot is HTML so text and
// circles never stretch.

import "./home-charts.css";

// A whole-number axis: steps of 1 up to 4, then 2, 5, 10...
function axis(max: number) {
  const top = Math.max(3, max);
  const step = top <= 4 ? 1 : top <= 10 ? 2 : top <= 25 ? 5 : Math.ceil(top / 50) * 10;
  const end = Math.ceil(top / step) * step;
  return { end, ticks: Array.from({ length: end / step + 1 }, (_, k) => k * step) };
}

function Grid({ ticks, end }: { ticks: number[]; end: number }) {
  return <>{ticks.map((t) => (
    <span key={t} className={t ? "hc-grid" : "hc-grid base"} style={{ bottom: `${(t / end) * 100}%` }}><small>{t}</small></span>
  ))}</>;
}

/** How many breaches began each month: a soft area under a fine line. */
export function MonthsArea({ months, labels }: { months: number[]; labels: string[] }) {
  const { end, ticks } = axis(Math.max(...months));
  const last = months.length - 1;
  // a little inset at both ends so the first and last values clear the axis
  const x = (k: number) => 4 + (k / Math.max(1, last)) * 92;
  const y = (n: number) => 100 - (n / end) * 100;
  // gentle curve between points that never overshoots
  const line = months.reduce((p, n, k) => {
    if (!k) return `M ${x(0)} ${y(n)}`;
    const mx = (x(k - 1) + x(k)) / 2;
    return `${p} C ${mx} ${y(months[k - 1])}, ${mx} ${y(n)}, ${x(k)} ${y(n)}`;
  }, "");
  return (
    <div className="hc" role="img" aria-label={months.map((n, k) => `${labels[k]}: ${n}`).join(", ")}>
      <div className="hc-plot">
        <Grid ticks={ticks} end={end} />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id="hc-area" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#3d72e8" stopOpacity=".32" /><stop offset="1" stopColor="#3d72e8" stopOpacity="0" /></linearGradient></defs>
          <path d={`${line} L ${x(last)} 100 L ${x(0)} 100 Z`} fill="url(#hc-area)" />
          <path d={line} className="hc-line" vectorEffect="non-scaling-stroke" />
        </svg>
        {months.map((n, k) => (
          <span key={k} className={`hc-pt${k === last ? " now" : ""}`} style={{ left: `${x(k)}%`, top: `${y(n)}%` }}>
            {n > 0 && <b>{n}</b>}
          </span>
        ))}
      </div>
      <div className="hc-x">{labels.map((l, k) => <small key={k} className={k === last ? "now" : undefined} style={{ left: `${x(k)}%` }}>{l}</small>)}</div>
    </div>
  );
}

/** Where the open breaches are: one slim column per step, rose for the late ones. */
export function StepColumns({ steps }: { steps: { label: string; n: number; late: number }[] }) {
  const { end, ticks } = axis(Math.max(...steps.map((s) => s.n)));
  const at = (k: number) => ((k + 0.5) / steps.length) * 100;
  return (
    <div className="hc" role="img" aria-label={steps.map((s) => `${s.label}: ${s.n}${s.late ? `, ${s.late} late` : ""}`).join(", ")}>
      <div className="hc-plot">
        <Grid ticks={ticks} end={end} />
        {steps.map((s, k) => (
          <span key={s.label} className="hc-col" style={{ left: `${at(k)}%`, height: `${(s.n / end) * 100}%` }}>
            <b className={s.n ? undefined : "zero"}>{s.n}</b>
            {s.n - s.late > 0 && <i className="ok" style={{ flexGrow: s.n - s.late }} />}
            {s.late > 0 && <i className="late" style={{ flexGrow: s.late }} />}
          </span>
        ))}
      </div>
      <div className="hc-x">{steps.map((s, k) => <small key={s.label} style={{ left: `${at(k)}%` }}>{s.label}</small>)}</div>
    </div>
  );
}

/** One breakdown bar with its key underneath. */
export function Breakdown({ parts }: { parts: { key: string; label: string; n: number }[] }) {
  const total = parts.reduce((t, p) => t + p.n, 0);
  return (
    <div className="hc-bd">
      <span className="hc-bar" aria-hidden="true">
        {total ? parts.map((p) => p.n > 0 && <i key={p.key} className={p.key} style={{ flexGrow: p.n }} />) : <i className="none" style={{ flexGrow: 1 }} />}
      </span>
      <ul>
        {parts.map((p) => <li key={p.key}><span><i className={p.key} />{p.label}</span><b className={p.key === "over" && p.n ? "late" : undefined}>{p.n}</b></li>)}
      </ul>
    </div>
  );
}

/** A few horizontal bars, one per row, longest = the largest value. */
export function Bars({ rows }: { rows: { key: string; label: string; n: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ul className="hc-bars" role="img" aria-label={rows.map((r) => `${r.label}: ${r.n}`).join(", ")}>
      {rows.map((r) => (
        <li key={r.key}>
          <span><small>{r.label}</small><b className={r.key === "over" && r.n ? "late" : undefined}>{r.n}</b></span>
          <i aria-hidden="true"><i className={r.key} style={{ width: `${(r.n / max) * 100}%` }} /></i>
        </li>
      ))}
    </ul>
  );
}
