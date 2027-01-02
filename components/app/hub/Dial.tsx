import "./dial.css";
import type { RingTone } from "./ClockRing";

// The glass clock of the big strip (Home, an incident, Report a breach): a
// rendered glass ring whose tube fills with the share of the time limit used.
// run = time left, warn = under a day left, late = past due (full), done =
// every notice sent (full), idle = nothing running (empty). `marks` are the
// numbers at one third, two thirds and the end of the limit.
const TICKS = Array.from({ length: 72 }, (_, i) => i);

export default function Dial({ tone, share = 0, big, unit, marks = [], label, small = false }: {
  tone: RingTone; share?: number; big: string; unit: string; marks?: string[]; label: string; small?: boolean;
}) {
  const used = tone === "late" || tone === "done" ? 100 : tone === "idle" ? 0 : Math.max(3, Math.min(100, share * 100));
  const at = [[153, 139], [47, 139], [100, 37]];
  return (
    <div className={`dial ${tone}${small ? " small" : ""}${big.length > 3 ? " word" : ""}`} role="img" aria-label={label}>
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <defs>
          <linearGradient id="dial-tube" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="var(--t)" /><stop offset=".45" stopColor="var(--t)" stopOpacity=".62" /><stop offset="1" stopColor="var(--t)" stopOpacity=".95" />
          </linearGradient>
        </defs>
        {used > 0 && <>
          <circle className="arc" cx="100" cy="100" r="93.5" stroke="var(--t)" strokeOpacity=".2" strokeWidth="12.4" pathLength="100" strokeDasharray={`${used} 200`} transform="rotate(-90 100 100)" />
          <circle className="arc" cx="100" cy="100" r="93.5" stroke="url(#dial-tube)" strokeOpacity=".92" strokeWidth="6.2" pathLength="100" strokeDasharray={`${used} 200`} transform="rotate(-90 100 100)" />
        </>}
        <g fill="none" stroke="#fff" strokeLinecap="round">
          <path d="M17.3 54.4A94.5 94.5 0 0 1 62.8 13.1" strokeWidth="1.1" strokeOpacity=".8" />
          <path d="M70.8 10.2A94.5 94.5 0 0 1 77 8.3" strokeWidth="1.1" strokeOpacity=".7" />
          <path d="M181 143A91 91 0 0 1 150 176" strokeWidth="1" strokeOpacity=".5" />
        </g>
        <g stroke="#8494ae" strokeLinecap="round">
          {TICKS.map((i) => <path key={i} d={i % 6 ? "M100 18.5V21.5" : "M100 17V24"} strokeWidth={i % 6 ? 0.7 : 1.2} transform={`rotate(${i * 5} 100 100)`} />)}
        </g>
        {marks.map((m, i) => m && <text key={i} x={at[i][0]} y={at[i][1]} textAnchor="middle">{m}</text>)}
      </svg>
      <span className="dial-mid" aria-hidden="true"><b>{big}</b><small>{unit}</small></span>
    </div>
  );
}
