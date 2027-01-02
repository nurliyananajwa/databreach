"use client";

import Link from "next/link";
import { useState } from "react";
import Icon from "@/components/app/hub/icons";
import Pending from "@/components/app/hub/Pending";
import { BREACH_STEPS } from "@/lib/steps";
import { INCIDENT_TYPES, TYPE_LABEL, type IncidentType } from "@/lib/incidents";
import { KindColumns, MiniRing, type KindMonth } from "@/components/app/Charts";
import { KIND_GROUPS } from "@/lib/kinds";

const day = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });

export type Row = {
  id: string; code: string; title: string; type: IncidentType; status: string; by: string;
  chip: { text: string; hot: boolean };
  /** the colour of the row: late, under a day, running, notified or decided, nothing running */
  tone: "late" | "warn" | "run" | "done" | "calm";
  /** the small time ring: share of the running time limit used, and its short label */
  ring: { share: number; short: string };
  /** 0 to 3, or 4 when all four steps are done */
  step: number; reported: string;
};

// The list as its own panel, in Home's language: each breach with a small time
// ring, its step and its time left in colour (no coloured blocks). Beside it
// the count of each type, which filters the list (the supervisor asked to see
// incidents "by type and status"), and where the open ones are in the steps.
export default function IncidentList({ rows, closedView, head, months }: { rows: Row[]; closedView: boolean; head: React.ReactNode; months: KindMonth[] }) {
  const [type, setType] = useState<IncidentType | "">("");
  const shown = type ? rows.filter((r) => r.type === type) : rows;
  const counts = INCIDENT_TYPES.map((t) => ({ t, n: rows.filter((r) => r.type === t).length })).filter((c) => c.n > 0);
  const total = Math.max(1, rows.length);
  const bySteps = [...BREACH_STEPS.map((s) => s.short), "Done"].map((label, k) => ({ label, n: rows.filter((r) => Math.min(r.step, 4) === k).length }));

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
                  <MiniRing share={r.ring.share} tone={r.tone === "calm" ? (r.ring.short === "✓" ? "done" : "idle") : r.tone} text={r.ring.short} />
                  <span className="what">
                    <b>{r.title}</b>
                    <small><code>{r.code}</code> · {TYPE_LABEL[r.type]} · {r.status}</small>
                  </span>
                  <span className="il-step">
                    <ol className="il-steps" aria-hidden="true">
                      {BREACH_STEPS.map((s, k) => <li key={s.short} className={k < r.step ? "done" : k === r.step ? "now" : undefined} />)}
                    </ol>
                    <small>{r.step >= 4 ? "All four steps done" : `Step ${r.step + 1} · ${BREACH_STEPS[r.step].short}`}</small>
                  </span>
                  <span className="il-time"><em>{r.chip.text}</em><small>{r.by}, {day.format(new Date(r.reported))}</small></span>
                  <Pending />
                </Link>
              </li>
            ))}
          </ul>
        )}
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
            <ol className="il-track" aria-label={bySteps.map((s) => `${s.label}: ${s.n}`).join(", ")}>
              {bySteps.map((s) => (
                <li key={s.label} className={s.n ? "on" : undefined}><b>{s.n}</b><i /><small>{s.label}</small></li>
              ))}
            </ol>
          </section>
        )}
        <section className="dash-panel il-months" aria-labelledby="mon-h">
          <div className="dash-ph"><div><h2 id="mon-h">By month</h2><p>Breaches by the month the business became aware, open and closed, by kind</p></div></div>
          <p className="fp-num"><b>{months.reduce((a, m) => a + m.n, 0)}</b> in the last 6 months</p>
          <KindColumns months={months} kinds={[...KIND_GROUPS]} />
        </section>
      </div>
    </>
  );
}
