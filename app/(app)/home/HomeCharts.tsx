// Home's charts: three familiar kinds (an area line, slim columns, one
// breakdown bar), each answering one plain question. One main colour (blue),
// rose only for what is late. Drawn as SVG on a fixed grid so lines stay crisp.

const W = 400;

// A whole-number axis: steps of 1 up to 4, then 2, 5, 10...
function axis(max: number) {
  const top = Math.max(3, max);
  const step = top <= 4 ? 1 : top <= 10 ? 2 : top <= 25 ? 5 : Math.ceil(top / 50) * 10;
  const end = Math.ceil(top / step) * step;
  return { end, ticks: Array.from({ length: end / step + 1 }, (_, k) => k * step) };
}

/** How many breaches began each month: a soft area under a fine line. */
export function MonthsArea({ months, labels }: { months: number[]; labels: string[] }) {
  const H = 160, L = 24, R = 10, T = 20, B = 26;
  const { end, ticks } = axis(Math.max(...months));
  const x = (k: number) => L + (k * (W - L - R)) / Math.max(1, months.length - 1);
  const y = (n: number) => T + (1 - n / end) * (H - T - B);
  // gentle curve through the points, never overshooting (monotone in x)
  const pts = months.map((n, k) => [x(k), y(n)] as const);
  const line = pts.reduce((p, [px, py], k) => {
    if (!k) return `M ${px} ${py}`;
    const [qx, qy] = pts[k - 1]; const mx = (qx + px) / 2;
    return `${p} C ${mx} ${qy}, ${mx} ${py}, ${px} ${py}`;
  }, "");
  const last = months.length - 1;
  return (
    <svg className="hc" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={months.map((n, k) => `${labels[k]}: ${n}`).join(", ")}>
      <defs>
        <linearGradient id="hc-area" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#3d72e8" stopOpacity=".32" /><stop offset="1" stopColor="#3d72e8" stopOpacity="0" /></linearGradient>
      </defs>
      {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className={t ? "hc-grid" : "hc-base"} /><text x={L - 10} y={y(t) + 4} className="hc-tick" textAnchor="end">{t}</text></g>)}
      <path d={`${line} L ${x(last)} ${y(0)} L ${x(0)} ${y(0)} Z`} fill="url(#hc-area)" />
      <path d={line} className="hc-line" />
      {pts.map(([px, py], k) => (
        <g key={k}>
          <circle cx={px} cy={py} r={k === last ? 4.5 : 3.5} className={k === last ? "hc-dot now" : "hc-dot"} />
          {months[k] > 0 && <text x={px} y={py - 11} textAnchor="middle" className="hc-val">{months[k]}</text>}
          <text x={px} y={H - 8} textAnchor={k === 0 ? "start" : k === last ? "end" : "middle"} className={k === last ? "hc-tick now" : "hc-tick"}>{labels[k]}</text>
        </g>
      ))}
    </svg>
  );
}

/** Where the open breaches are: one slim column per step, rose for the late ones. */
export function StepColumns({ steps }: { steps: { label: string; n: number; late: number }[] }) {
  const H = 160, L = 24, R = 4, T = 20, B = 26;
  const { end, ticks } = axis(Math.max(...steps.map((s) => s.n)));
  const band = (W - L - R) / steps.length, bw = Math.min(34, band * 0.42);
  const y = (n: number) => T + (1 - n / end) * (H - T - B);
  return (
    <svg className="hc" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={steps.map((s) => `${s.label}: ${s.n}${s.late ? `, ${s.late} late` : ""}`).join(", ")}>
      <defs>
        <linearGradient id="hc-col" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#5a8cf3" /><stop offset="1" stopColor="#2f63de" /></linearGradient>
        <linearGradient id="hc-late" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#f2577a" /><stop offset="1" stopColor="#e11d48" /></linearGradient>
      </defs>
      {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className={t ? "hc-grid" : "hc-base"} /><text x={L - 10} y={y(t) + 4} className="hc-tick" textAnchor="end">{t}</text></g>)}
      {steps.map((s, k) => {
        const cx = L + band * k + band / 2, x0 = cx - bw / 2;
        const ok = s.n - s.late;
        return (
          <g key={s.label}>
            {/* rounded top only, 3px: slim, not pill-shaped */}
            {ok > 0 && <path d={col(x0, y(s.n), bw, y(s.late) - y(s.n), s.late === 0)} fill="url(#hc-col)" />}
            {s.late > 0 && <path d={col(x0, y(s.late), bw, y(0) - y(s.late), ok === 0)} fill="url(#hc-late)" />}
            <text x={cx} y={y(s.n) - 8} textAnchor="middle" className={s.n ? "hc-val" : "hc-val zero"}>{s.n}</text>
            <text x={cx} y={H - 8} textAnchor="middle" className="hc-tick">{s.label}</text>
          </g>
        );
      })}
    </svg>
  );
}
function col(x: number, y: number, w: number, h: number, roundTop: boolean) {
  const r = roundTop ? Math.min(3, h) : 0;
  return `M ${x} ${y + h} V ${y + r} Q ${x} ${y} ${x + r} ${y} H ${x + w - r} Q ${x + w} ${y} ${x + w} ${y + r} V ${y + h} Z`;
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
