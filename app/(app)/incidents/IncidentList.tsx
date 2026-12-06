"use client";

import Link from "next/link";
import { useState } from "react";
import Icon from "@/components/app/hub/icons";
import Pending from "@/components/app/hub/Pending";
import { Empty } from "@/components/app/hub/ui";
import { INCIDENT_TYPES, TYPE_LABEL, type IncidentType } from "@/lib/incidents";

export type Row = {
  id: string; code: string; title: string; type: IncidentType; status: string; by: string;
  chip: { text: string; hot: boolean };
};

// The list for the open folder tab, and beside it the count of each type
// (the supervisor asked to see incidents "by type and status").
export default function IncidentList({ rows, closedView }: { rows: Row[]; closedView: boolean }) {
  const [type, setType] = useState<IncidentType | "">("");
  const shown = type ? rows.filter((r) => r.type === type) : rows;
  const counts = INCIDENT_TYPES.map((t) => ({ t, n: rows.filter((r) => r.type === t).length })).filter((c) => c.n > 0);

  return (
    <>
      <section className="hub-card inv-side-card inc-still" style={{ animationDelay: ".2s" }} aria-labelledby="type-h">
        <div className="hub-ch"><div>
          <h2 id="type-h"><Icon name="chart" />By type</h2>
          <p className="sub">{closedView ? "Closed incidents" : "Open incidents"}</p>
        </div></div>
        <div className="inv-field inc-filter">
          <label htmlFor="type-filter">Show only</label>
          <select id="type-filter" value={type} onChange={(e) => setType(e.target.value as IncidentType | "")}>
            <option value="">All types</option>
            {counts.map(({ t }) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
        </div>
        <dl className="inc-types">
          {counts.map(({ t, n }) => <div key={t}><dt>{TYPE_LABEL[t]}</dt><dd>{n}</dd></div>)}
        </dl>
      </section>

      <section className="hub-card inv-wide inc-still" style={{ animationDelay: ".25s" }} aria-labelledby="inc-h">
        <div className="hub-ch"><div>
          <h2 id="inc-h"><Icon name="list" />{closedView ? "Closed incidents" : "Open incidents"} <span className="inv-count">{shown.length}</span></h2>
          <p className="sub">{closedView ? "Kept for at least two years" : "Most urgent first"}</p>
        </div></div>
        {shown.length === 0 ? (
          <Empty icon="alert" title={closedView ? "Nothing closed yet" : "No open incidents"}
            body={closedView ? "Incidents appear here once they are closed." : "Reported breaches appear here."} />
        ) : (
          <ul className="inc-list">
            {shown.map((r) => (
              <li key={r.id}>
                <Link href={`/incidents/${r.id}`}>
                  <span className="what">
                    <b>{r.title}</b>
                    <small>{r.code} · {TYPE_LABEL[r.type]} · reported by {r.by}</small>
                  </span>
                  <span className="inc-chip">{r.status}</span>
                  <span className={`inc-chip${r.chip.hot ? " hot" : ""}`}>{r.chip.text}</span>
                  <Pending />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
