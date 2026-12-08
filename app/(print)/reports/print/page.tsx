import "@fontsource-variable/geist";
import "./print.css";
import { requirePage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { STATUS_LABEL, TYPE_LABEL } from "@/lib/incidents";
import { decisionShort, toldLate, type RegisterRow } from "@/lib/register";
import { STAGES, inReport, monthLabel, periodText, readReportFilters, summarise } from "@/lib/reports";
import PrintNow from "./PrintNow";

export const metadata = { title: "Incident report · Data Breach System" };

const day = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });
const stamp = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });

// The printable incident report (no app frame). The browser's print dialog
// saves it as a PDF. Same rows and numbers as the Reports page.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const db = await createClient();
  const [me, sp, regQ] = await Promise.all([requirePage("/reports"), searchParams, db.rpc("breach_register")]);
  const f = readReportFilters(sp);
  const rows = inReport((regQ.data ?? []) as RegisterRow[], f);
  const s = summarise(rows, f);
  const top = Math.max(1, ...s.byMonth);

  return (
    <main className="prt">
      <PrintNow />
      <header className="prt-head">
        <p className="prt-org">{me.orgName}</p>
        <h1>Personal Data Breach Report</h1>
      </header>

      <table className="prt-info">
        <tbody>
          <tr><th>Reporting period</th><td>{periodText(f)}</td><th>Prepared by</th><td>{me.fullName}</td></tr>
          <tr><th>Incident type</th><td>{f.type ? TYPE_LABEL[f.type] : "All types"}</td><th>Date generated</th><td>{stamp.format(new Date())}</td></tr>
          <tr><th>Stage</th><td>{f.stage ? STATUS_LABEL[f.stage] : "All stages"}</td><th>Total incidents</th><td>{s.total}</td></tr>
        </tbody>
      </table>

      {regQ.error ? <p>The report could not be loaded.</p> : <>
        <section>
          <h2>1. Summary</h2>
          <table className="prt-sum">
            <tbody>
              <tr><th>Incidents recorded</th><td>{s.total}</td><th>Open</th><td>{s.open}</td></tr>
              <tr><th>Commissioner notice required</th><td>{s.needed}</td><th>Closed</th><td>{s.total - s.open}</td></tr>
              <tr><th>Notified within 72 hours</th><td>{s.onTime}</td><th>Register only</th><td>{s.registerOnly}</td></tr>
              <tr><th>Notified after 72 hours</th><td>{s.late}</td><th>People affected</th><td>{s.people.toLocaleString("en-MY")}</td></tr>
              <tr><th>Not yet notified</th><td>{s.notYet}</td><th>Involving sensitive data</th><td>{s.sensitive}</td></tr>
            </tbody>
          </table>
        </section>

        <section>
          <h2>2. Incidents by month</h2>
          <div className="prt-bars">
            {s.months.map((m, i) => (
              <div key={m}><span className="prt-n">{s.byMonth[i]}</span><i style={{ height: `${(s.byMonth[i] / top) * 100}%` }} /><span>{monthLabel(m, s.months.length > 12)}</span></div>
            ))}
          </div>
        </section>

        <section>
          <h2>3. Incidents by type and stage</h2>
          <table className="prt-grid">
            <thead><tr><th>Type</th>{STAGES.map((st) => <th key={st}>{STATUS_LABEL[st]}</th>)}<th>Total</th></tr></thead>
            <tbody>{s.matrix.map((r) => <tr key={r.type}><th>{r.label}</th>{r.cells.map((n, i) => <td key={i}>{n}</td>)}<td>{r.cells.reduce((a, b) => a + b, 0)}</td></tr>)}</tbody>
            <tfoot><tr><th>Total</th>{s.byStage.map((x) => <td key={x.stage}>{x.n}</td>)}<td>{s.total}</td></tr></tfoot>
          </table>
        </section>

        <section className="prt-list">
          <h2>4. Incident list</h2>
          {rows.length === 0 ? <p>No incidents were recorded in this period.</p> : (
            <table className="prt-grid">
              <thead><tr><th>No.</th><th>Incident</th><th>Type</th><th>Date aware</th><th>People</th><th>Decision</th><th>Commissioner notified</th><th>Stage</th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.incident_id}>
                    <td>{i + 1}</td>
                    <th>{r.code}<br /><span>{r.title}</span></th>
                    <td>{TYPE_LABEL[r.incident_type] ?? r.incident_type}</td>
                    <td>{day.format(new Date(r.aware_at))}</td>
                    <td>{r.individuals_affected?.toLocaleString("en-MY") ?? "-"}</td>
                    <td>{decisionShort(r)}</td>
                    <td>{r.commissioner_sent_at ? `${day.format(new Date(r.commissioner_sent_at))}${toldLate(r) ? " (late)" : ""}` : "-"}</td>
                    <td>{STATUS_LABEL[r.status] ?? r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </>}
    </main>
  );
}
