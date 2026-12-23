import Link from "next/link";
import Icon from "@/components/app/hub/icons";

// The data map: one raised tile for each place where personal data is kept,
// with its data sets hanging from it. A data set that an open breach involves
// becomes a coloured bar (like a booking on a calendar) naming the incident and
// its time left. Breaches not linked to a data set yet get a tile of their own,
// so nothing urgent is hidden. Every line on it is a real "kept here" link.

export type Tone = "late" | "warn" | "run" | "done" | "idle";
export type MapSet = { id: string; code: string; name: string; place: string; records: number | null; fields: number; sensitive: number };
export type MapIncident = { id: string; code: string; tone: Tone; when: string; setIds: string[] };

const RANK: Record<Tone, number> = { late: 4, warn: 3, run: 2, done: 1, idle: 0 };
const BY_RANK: Tone[] = ["idle", "done", "run", "warn", "late"];
const nf = new Intl.NumberFormat("en-MY");

export default function DataMap({ sets, incidents }: { sets: MapSet[]; incidents: MapIncident[] }) {
  // Group by place; places with the worst breach first.
  const places: { key: string; label: string; sets: MapSet[] }[] = [];
  for (const s of sets) {
    const key = s.place.trim().toLowerCase();
    const p = places.find((x) => x.key === key);
    if (p) p.sets.push(s); else places.push({ key, label: s.place.trim(), sets: [s] });
  }
  const hits = (id: string) => incidents.filter((i) => i.setIds.includes(id)).sort((a, b) => RANK[b.tone] - RANK[a.tone]);
  const worst = (ss: MapSet[]) => Math.max(-1, ...ss.flatMap((s) => hits(s.id).map((i) => RANK[i.tone])));
  places.sort((a, b) => worst(b.sets) - worst(a.sets));
  const unlinked = incidents.filter((i) => i.setIds.length === 0 && i.tone !== "done" && i.tone !== "idle");

  const cards = places.length + (unlinked.length ? 1 : 0);
  const cols = Math.min(Math.max(cards, 1), 4);
  const rows = Math.ceil(cards / cols);
  const room = rows === 1 ? 4 : 1;   // chips a tile shows before "+ more"

  if (cards === 0) {
    return (
      <div className="dboard empty">
        <div className="dmap-empty"><span className="dplace-ic"><Icon name="db" /></span><p><b>No data sets yet</b>Add what personal data the business keeps, and where. Each place appears here as a tile.</p><Link href="/inventory/new" className="dash-pill">Add a data set</Link></div>
      </div>
    );
  }

  return (
    <div className={`dboard rows-${Math.min(rows, 3)}`} style={{ "--cols": cols } as React.CSSProperties}>
      {unlinked.length > 0 && (
        <article className="dplace wait">
          <header><span className="dplace-ic"><Icon name="alert" /></span><div><b>Not linked yet</b><small>No data set confirmed</small></div></header>
          <ul className="dchips">
            {unlinked.slice(0, room).map((i) => (
              <li key={i.id} className={`lit ${i.tone}`}><Link href={`/incidents/${i.id}`}><span><b><span>{i.code}</span> <span>{i.when}</span></b><small>Link its data set</small></span></Link></li>
            ))}
            {unlinked.length > room && <li className="more"><Link href="/incidents">+ {unlinked.length - room} more</Link></li>}
          </ul>
        </article>
      )}
      {places.map((p) => {
        // one chip per data set and breach; data sets in no breach after them
        const lit = p.sets.flatMap((s) => hits(s.id).map((i) => ({ s, i })));
        const calm = p.sets.filter((s) => hits(s.id).length === 0);
        const shown = lit.slice(0, room);
        const calmShown = calm.slice(0, Math.max(0, room - shown.length));
        const more = lit.length - shown.length + calm.length - calmShown.length;
        const w = worst(p.sets);
        const records = p.sets.reduce((a, s) => a + (s.records ?? 0), 0);
        const fields = p.sets.reduce((a, s) => a + s.fields, 0), sens = p.sets.reduce((a, s) => a + s.sensitive, 0);
        return (
          <article key={p.key} className={`dplace${w >= 0 ? " " + BY_RANK[w] : ""}`}>
            <header>
              <span className="dplace-ic"><Icon name="db" /></span>
              <div><b title={p.label}>{p.label}</b><small>{p.sets.length} data set{p.sets.length === 1 ? "" : "s"}</small></div>
            </header>
            <ul className="dchips">
              {shown.map(({ s, i }) => (
                <li key={s.id + i.id} className={`lit ${i.tone}`}><Link href={`/incidents/${i.id}`}><span><b><span>{i.code}</span> <span>{i.when}</span></b><small>{s.name}</small></span></Link></li>
              ))}
              {calmShown.map((s) => (
                <li key={s.id}><Link href={`/inventory/${s.id}`}><span><b>{s.name}</b><small>{s.fields} field{s.fields === 1 ? "" : "s"}{s.sensitive ? ` · ${s.sensitive} sensitive` : ""}</small></span></Link></li>
              ))}
              {more > 0 && rows === 1 && <li className="more"><Link href="/inventory">+ {more} more</Link></li>}
            </ul>
            <footer>{records > 0 && rows === 1 && <p className="dplace-n"><b>{nf.format(records)}</b> records kept here</p>}<span>Sensitive fields: {sens} of {fields}</span><i><b style={{ width: `${fields ? (sens / fields) * 100 : 0}%` }} /></i></footer>
          </article>
        );
      })}
      {cards % cols !== 0 && (
        <article className="dplace sum" style={{ gridColumn: `span ${cols - (cards % cols)}` }}>
          <p><b>{nf.format(sets.reduce((a, s) => a + (s.records ?? 0), 0))}</b>records in {sets.length} data sets, {places.length} places</p>
          <Link href="/inventory" className="dash-pill sm"><Icon name="db" />Open the inventory</Link>
        </article>
      )}
    </div>
  );
}
