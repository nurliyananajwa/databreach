import Link from "next/link";
import Icon from "@/components/app/hub/icons";

// The data map: every active data set as a point, joined to the place where it
// is kept. A data set that an open breach involves lights up in that breach's
// colour, with a pin naming the incident and its time left. Breaches not yet
// linked to a data set wait in the corner, so nothing urgent is hidden.

export type Tone = "late" | "warn" | "run" | "done" | "idle";
export type MapSet = { id: string; code: string; name: string; place: string; fields: number; sensitive: number };
export type MapIncident = { id: string; code: string; tone: Tone; when: string; setIds: string[] };

const W = 880, H = 330;
const RANK: Record<Tone, number> = { late: 4, warn: 3, run: 2, done: 1, idle: 0 };
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

export default function DataMap({ sets, incidents }: { sets: MapSet[]; incidents: MapIncident[] }) {
  // Places in the order their first data set appears (codes are sorted).
  const places: { key: string; label: string; sets: MapSet[] }[] = [];
  for (const s of sets) {
    const key = s.place.trim().toLowerCase();
    const p = places.find((x) => x.key === key);
    if (p) p.sets.push(s); else places.push({ key, label: s.place.trim(), sets: [s] });
  }
  const n = places.length;
  const span = (W - 150) / Math.max(n, 1);
  const pos = places.map((p, i) => ({
    ...p,
    x: n === 1 ? W / 2 : 75 + span * (i + 0.5),
    // more than four places: two staggered rows, so each has room
    y: n > 4 ? H * (i % 2 ? 0.74 : 0.42) : H * 0.56 + (n === 1 ? 0 : H * 0.17 * Math.sin(i * 1.9 + 0.8)),
  }));
  const R = Math.max(34, Math.min(84, (n > 4 ? span * 1.6 : span) * 0.4));
  const many = sets.length > 10;

  // Each data set's breaches, worst first.
  const hits = (id: string) => incidents.filter((i) => i.setIds.includes(id)).sort((a, b) => RANK[b.tone] - RANK[a.tone]);
  const points = pos.flatMap((p, i) => p.sets.map((s, j) => {
    const k = p.sets.length;
    const a = (-90 + (k === 1 ? 0 : -60 + (120 * j) / (k - 1)) + (k > 4 ? (360 * j) / k + 60 : 0)) * (Math.PI / 180);
    const r = k > 4 ? R : R * (k === 1 ? 1 : 1);
    return { s, x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r * 0.8, px: p.x, py: p.y, inc: hits(s.id), i };
  }));
  const lit = points.filter((q) => q.inc.length);
  const unlinked = incidents.filter((i) => i.setIds.length === 0 && i.tone !== "done" && i.tone !== "idle");

  // A soft route through the places, like a path across the map.
  const route = pos.length > 1 ? pos.map((p, i) => {
    if (i === 0) return `M${p.x},${p.y}`;
    const q = pos[i - 1], mx = (q.x + p.x) / 2;
    return `C${mx},${q.y} ${mx},${p.y} ${p.x},${p.y}`;
  }).join(" ") : "";

  return (
    <div className="dmap">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${sets.length} data sets kept in ${n} place${n === 1 ? "" : "s"}; ${lit.length} in an open breach`}>
        <defs>
          <pattern id="dm-dots" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="7" cy="7" r=".9" fill="#c9ced7" /></pattern>
          <radialGradient id="dm-fade" cx="50%" cy="55%" r="62%"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
          <mask id="dm-mask"><rect width={W} height={H} fill="url(#dm-fade)" /></mask>
          <radialGradient id="dm-gloss" cx="35%" cy="30%" r="70%"><stop offset="0" stopColor="#fff" stopOpacity=".9" /><stop offset=".45" stopColor="#fff" stopOpacity="0" /></radialGradient>
          {([["late", "#ff8a78", "#ec4a42"], ["warn", "#ffd660", "#f4ae1f"], ["run", "#6f9bff", "#2f6bff"], ["done", "#4fd394", "#17a862"]] as const).map(([k, a, b]) => (
            <linearGradient key={k} id={`dm-g-${k}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient>
          ))}
          <filter id="dm-glow" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="6" /></filter>
        </defs>
        <rect width={W} height={H} fill="url(#dm-dots)" mask="url(#dm-mask)" />
        {/* contour lines round each place */}
        {pos.map((p) => [1, 1.55, 2.15].map((m) => (
          <ellipse key={p.key + m} cx={p.x} cy={p.y} rx={R * m} ry={R * m * 0.62} className="dm-contour" />
        )))}
        {route && <path d={route} className="dm-route" />}
        {/* links from each data set to its place */}
        {points.map((q) => <line key={"l" + q.s.id} x1={q.px} y1={q.py} x2={q.x} y2={q.y} className={`dm-link ${q.inc[0]?.tone ?? ""}`} />)}
        {/* places */}
        {pos.map((p) => (
          <g key={p.key} className="dm-place">
            <circle cx={p.x} cy={p.y} r="15" className="dm-place-dot" />
            <circle cx={p.x} cy={p.y} r="15" fill="url(#dm-gloss)" />
            <path d={`M${p.x - 5},${p.y - 4}v8c0,1.6 10,1.6 10,0v-8M${p.x - 5},${p.y - 4}c0,-1.6 10,-1.6 10,0c0,1.6 -10,1.6 -10,0M${p.x - 5},${p.y}c0,1.6 10,1.6 10,0`} className="dm-place-ic" />
            <text x={p.x} y={p.y + 32} className="dm-place-t">{cut(p.label, many ? 16 : 24)}</text>
          </g>
        ))}
        {/* data sets */}
        {points.map((q) => {
          const t = q.inc[0]?.tone;
          return (
            <g key={q.s.id} className={`dm-set ${t ?? ""}`}>
              <title>{`${q.s.code} ${q.s.name} · ${q.s.place}${q.inc.length ? ` · ${q.inc.map((i) => i.code).join(", ")}` : ""}`}</title>
              {/* its fields, as small dots round it (sensitive ones darker) */}
              {Array.from({ length: Math.min(q.s.fields, 12) }, (_, f) => {
                const a = (f / Math.min(q.s.fields, 12)) * Math.PI * 2 + q.i;
                return <circle key={f} cx={q.x + Math.cos(a) * 17} cy={q.y + Math.sin(a) * 17} r="2.2" className={`dm-field${f < q.s.sensitive ? " sens" : ""}`} />;
              })}
              {t && <circle cx={q.x} cy={q.y} r="13" className="dm-halo" filter="url(#dm-glow)" />}
              <circle cx={q.x} cy={q.y} r={t ? 8 : 6} className="dm-set-dot" />
              <circle cx={q.x} cy={q.y} r={t ? 8 : 6} fill="url(#dm-gloss)" />
              {!many && !t && <text x={q.x} y={q.y - 25} className="dm-set-t">{cut(q.s.name, 18)}</text>}
            </g>
          );
        })}
        {/* pins over the data sets in a breach */}
        {lit.map((q) => {
          const w = 168, x = Math.min(Math.max(q.x - w / 2, 6), W - w - 6), top = Math.max(q.y - 64, 4);
          const head = q.inc.map((i) => i.code).join(", ");
          return (
            <g key={"p" + q.s.id} className={`dm-pin ${q.inc[0].tone}`}>
              <line x1={q.x} y1={top + 42} x2={q.x} y2={q.y - 9} className="dm-stem" />
              <rect x={x} y={top} width={w} height="42" rx="13" className="dm-pin-box" />
              <rect x={x + 1} y={top + 1} width={w - 2} height="18" rx="12" fill="#ffffff" opacity=".16" />
              <text x={x + 12} y={top + 17} className="dm-pin-h">{cut(head, 20)}</text>
              <text x={x + 12} y={top + 34} className="dm-pin-s">{cut(`${q.s.name} · ${q.inc[0].when}`, 27)}</text>
            </g>
          );
        })}
      </svg>

      {unlinked.length > 0 && (
        <div className="dmap-wait">
          <p>Not linked to a data set yet</p>
          <ul>
            {unlinked.slice(0, 3).map((i) => (
              <li key={i.id}><Link href={`/incidents/${i.id}`} className={i.tone}><i />{i.code}<small>{i.when}</small></Link></li>
            ))}
          </ul>
        </div>
      )}
      {sets.length === 0 ? (
        <div className="dmap-empty"><Icon name="db" /><p><b>No data sets yet</b>Add what personal data the business keeps, and where. Each one appears here as a point.</p><Link href="/inventory/new" className="dash-pill">Add a data set</Link></div>
      ) : lit.length === 0 && unlinked.length === 0 ? (
        <p className="dmap-calm"><Icon name="check" />No data set is in an open breach</p>
      ) : null}
    </div>
  );
}
