"use client";

import Link from "next/link";
import { useState } from "react";
import Icon from "@/components/app/hub/icons";
import Pending from "@/components/app/hub/Pending";
import Avatar from "@/components/app/Avatar";
import { BREACH_STEPS } from "@/lib/steps";
import { INCIDENT_TYPES, TYPE_LABEL, klDateTime, type IncidentType } from "@/lib/incidents";

export type Row = {
  id: string; code: string; title: string; type: IncidentType; status: string; by: string;
  chip: { text: string; hot: boolean };
  /** the colour of the row: late, under a day, running, notified or decided, nothing running */
  tone: "late" | "warn" | "run" | "done" | "calm";
  /** 0 to 3, or 4 when all four steps are done */
  step: number; reported: string;
};

// The list as its own panel (urgent rows in solid colour), and beside it the
// count of each type, which filters the list (the supervisor asked to see
// incidents "by type and status"), and where the open ones are in the steps.
export default function IncidentList({ rows, closedView, head, months }: { rows: Row[]; closedView: boolean; head: React.ReactNode; months: { label: string; n: number }[] }) {
  const [type, setType] = useState<IncidentType | "">("");
  const shown = type ? rows.filter((r) => r.type === type) : rows;
  const counts = INCIDENT_TYPES.map((t) => ({ t, n: rows.filter((r) => r.type === t).length })).filter((c) => c.n > 0);
  const total = Math.max(1, rows.length);
  const bySteps = [...BREACH_STEPS.map((s) => s.short), "Done"].map((label, k) => ({ label, n: rows.filter((r) => Math.min(r.step, 4) === k).length }));
  const stepMost = Math.max(1, ...bySteps.map((s) => s.n));

  return (
    <>
      <section className="dash-panel il-main" aria-labelledby="inc-h">
        {head}
        <div className="il-listh">
          <h2>{closedView ? "Closed incidents" : "Open incidents"} <span>{shown.length}{type ? ` of ${rows.length}` : ""}</span></h2>
          {type && <button type="button" className="dash-pill sm" onClick={() => setType("")}><Icon name="x" />{TYPE_LABEL[type]}</button>}
        </div>
        {shown.length === 0 ? (
          <div className="il-empty"><span className="dash-orb" aria-hidden="true"><Icon name={closedView ? "check" : "shield"} /></span>
            <b>{closedView ? "Nothing closed yet" : "No open incidents"}</b>
            <p>{closedView ? "Incidents appear here once they are closed." : "Reported breaches appear here."}</p></div>
        ) : (
          <ul className="inc-list">
            {shown.map((r) => (
              <li key={r.id} className={r.tone}>
                <Link href={`/incidents/${r.id}`}>
                  <span className="il-when"><b>{r.chip.text}</b><small>{r.code}</small></span>
                  <span className="what">
                    <b>{r.title}</b>
                    <small>{TYPE_LABEL[r.type]} · {r.status}</small>
                  </span>
                  <ol className="il-steps" aria-label={r.step >= 4 ? "All four steps done" : `Step ${r.step + 1} of 4: ${BREACH_STEPS[r.step].label}`}>
                    {BREACH_STEPS.map((s, k) => <li key={s.short} className={k < r.step ? "done" : k === r.step ? "now" : undefined} title={s.label} />)}
                  </ol>
                  <span className="il-by"><Avatar name={r.by} /><span><small>Reported by</small>{r.by}<small>{klDateTime.format(new Date(r.reported))}</small></span></span>
                  <Pending />
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="il-months" aria-label={`Reported in the last 6 months: ${months.map((m) => `${m.label} ${m.n}`).join(", ")}`}>
          <p><b>{months.reduce((a, m) => a + m.n, 0)}</b> reported in the last 6 months, open and closed</p>
          <ol>{months.map((m) => {
            const top = Math.max(1, ...months.map((x) => x.n));
            return <li key={m.label} className={m.n ? "on" : undefined}><span>{m.n || ""}</span><i style={{ height: `${6 + (m.n / top) * 44}px` }} /><small>{m.label}</small></li>;
          })}</ol>
        </div>
      </section>

      <div className="il-side">
        <section className="dash-panel" aria-labelledby="type-h">
          <div className="dash-ph"><div><h2 id="type-h">By type</h2><p>Share of the {rows.length} {closedView ? "closed" : "open"} {rows.length === 1 ? "incident" : "incidents"}. Pick one to filter.</p></div></div>
          <dl className="inc-types">
            {counts.map(({ t, n }) => (
              <div key={t} className={type === t ? "on" : undefined}>
                <dt><button type="button" onClick={() => setType(type === t ? "" : t)} aria-pressed={type === t}>{TYPE_LABEL[t]}</button></dt>
                <dd>{n} <small>of {rows.length}</small></dd>
                <i aria-hidden="true"><b style={{ width: `${(n / total) * 100}%` }} /></i>
              </div>
            ))}
          </dl>
          {counts.length === 0 && <p className="il-p">No incidents here yet.</p>}
        </section>
        {!closedView && (
          <section className="dash-panel" aria-labelledby="stp-h">
            <div className="dash-ph"><div><h2 id="stp-h">By step</h2><p>Where the open incidents are</p></div></div>
            <div className="il-bars" aria-label={bySteps.map((s) => `${s.label}: ${s.n}`).join(", ")}>
              {bySteps.map((s) => (
                <div key={s.label} className={s.n ? "on" : undefined}><b>{s.n}</b><i style={{ height: `${8 + (s.n / stepMost) * 62}%` }} /><small>{s.label}</small></div>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
