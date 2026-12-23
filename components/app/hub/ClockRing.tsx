import Icon from "./icons";
import "./clock-ring.css";

// The 72-hour clock as a ring: the arc is the share of the 72 hours used.
// run = time left, warn = under a day left, late = past due (full ring),
// done = the notice went out (full, calm), idle = no clock running.
export type RingTone = "run" | "warn" | "late" | "done" | "idle";

export default function ClockRing({ used, tone, big, small, label, size = 216 }: {
  used: number; tone: RingTone; big: string; small: string; label: string; size?: number;
}) {
  const r = 44, c = 2 * Math.PI * r;
  const share = tone === "late" || tone === "done" ? 1 : tone === "idle" ? 0 : Math.max(0.02, Math.min(1, used / 72));
  return (
    <div className={`cring ${tone}`} style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="track" cx="50" cy="50" r={r} />
        {[0, 1, 2].map((k) => <line key={k} className="tick" x1="50" y1="2.5" x2="50" y2="7.5" transform={`rotate(${120 * (k + 1)} 50 50)`} />)}
        {share > 0 && <circle className="arc" cx="50" cy="50" r={r} strokeDasharray={`${share * c} ${c}`} transform="rotate(-90 50 50)" />}
      </svg>
      <span className="cring-c">
        {tone === "idle" || tone === "done" ? <Icon name={tone === "done" ? "check" : "shield"} /> : null}
        <b>{big}</b><small>{small}</small>
      </span>
    </div>
  );
}
