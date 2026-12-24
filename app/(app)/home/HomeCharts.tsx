// Home's charts: familiar kinds (soft area line, wide columns, horizontal
// bars), each answering one plain question. One main colour (blue), rose only
// for what is late. Every value is written on the chart, so there is no
// y-axis or grid: each chart scales to its own largest value.
//
// The charts fill whatever height their box has: the plot is positioned in
// percentages, the line and area are an SVG stretched to it (strokes keep
// their width), and every label and dot is HTML so nothing stretches.

import "./home-charts.css";

/** How many breaches began each month: a soft area under a smooth line. */
export function MonthsArea({ months, labels }: { months: number[]; labels: string[] }) {
  const top = Math.max(1, ...months);
  const last = months.length - 1;
  const x = (k: number) => 5 + (k / Math.max(1, last)) * 90;
  const y = (n: number) => 96 - (n / top) * 78; // headroom for the value labels
  const line = months.reduce((p, n, k) => {
    if (!k) return `M ${x(0)} ${y(n)}`;
    const mx = (x(k - 1) + x(k)) / 2;
    return `${p} C ${mx} ${y(months[k - 1])}, ${mx} ${y(n)}, ${x(k)} ${y(n)}`;
  }, "");
  return (
    <div className="hc" role="img" aria-label={months.map((n, k) => `${labels[k]}: ${n}`).join(", ")}>
      <div className="hc-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id="hc-area" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#3d72e8" stopOpacity=".5" /><stop offset=".7" stopColor="#7fa2fb" stopOpacity=".16" /><stop offset="1" stopColor="#7fa2fb" stopOpacity="0" /></linearGradient></defs>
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

/** Where the open breaches are: a wide rounded column per step on a soft
 *  full-height track, rose for the late ones. */
export function StepColumns({ steps }: { steps: { label: string; n: number; late: number }[] }) {
  const top = Math.max(1, ...steps.map((s) => s.n));
  return (
    <div className="hc hc-cols" role="img" aria-label={steps.map((s) => `${s.label}: ${s.n}${s.late ? `, ${s.late} late` : ""}`).join(", ")}>
      <div className="hc-plot">
        {steps.map((s) => (
          <span key={s.label} className="hc-track">
            <span className="hc-fill" style={{ height: s.n ? `${Math.max(14, (s.n / top) * 86)}%` : 0 }}>
              <b className={s.n ? undefined : "zero"}>{s.n}</b>
              {s.late > 0 && <i className="late" style={{ flexGrow: s.late }} />}
              {s.n - s.late > 0 && <i className="ok" style={{ flexGrow: s.n - s.late }} />}
            </span>
          </span>
        ))}
      </div>
      <div className="hc-xs">{steps.map((s) => <small key={s.label}>{s.label}</small>)}</div>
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
