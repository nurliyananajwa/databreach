import "@fontsource-variable/geist";
import "./print.css";
import { requirePage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { STATUS_LABEL, TYPE_LABEL } from "@/lib/incidents";
import { decisionShort, toldLate, type RegisterRow } from "@/lib/register";
import { STAGES, filterText, inReport, monthLabel, readReportFilters, summarise } from "@/lib/reports";
import PrintNow from "./PrintNow";

export const metadata = { title: "Incident report · Data Breach System" };

const day = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });
const stamp = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });

// A plain, printable copy of the report (no app frame). The browser's print
// dialog saves it as a PDF. Same rows and numbers as the Reports page.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const db = await createClient();
  const [me, sp, regQ] = await Promise.all([requirePage("/reports"), searchParams, db.rpc("breach_register")]);
  const f = readReportFilters(sp);
  const rows = inReport((regQ.data ?? []) as RegisterRow[], f);
  const s = summarise(rows, f);
  const top = Math.max(1, ...s.byMonth);

  return (
    <main className="prt">
      <header className="prt-head">
        <div>
          <p className="prt-org">{me.orgName} · Data Breach System</p>
          <h1>Incident report</h1>
          <p className="prt-sub">{filterText(f)}</p>
        </div>
        <PrintNow />
      </header>
      {regQ.error ? <p>The report could not be loaded. Please close this page and try again.</p> : <>
        <section className="prt-nums">
          <div><b>{s.total}</b><span>incidents ({s.open} open)</span></div>
          <div><b>{s.onTime} of {s.needed}</b><span>Commissioner told within 72 hours{s.late ? ` · ${s.late} late` : ""}</span></div>
          <div><b>{s.people.toLocaleString("en-MY")}</b><span>people affected{s.sensitive ? ` · ${s.sensitive} with sensitive data` : ""}</span></div>
          <div><b>{s.registerOnly}</b><span>recorded only, not notified</span></div>
        </section>

        <section>
          <h2>Incidents by month</h2>
          <div className="prt-bars">
            {s.months.map((m, i) => (
              <div key={m}><span className="prt-n">{s.byMonth[i]}</span><i style={{ height: `${(s.byMonth[i] / top) * 100}%` }} /><span>{monthLabel(m, s.months.length > 12)}</span></div>
            ))}
          </div>
        </section>

        <section>
          <h2>Type and stage</h2>
          {s.total === 0 ? <p className="prt-muted">No incidents in this report.</p> : (
            <table>
              <thead><tr><th>Type</th>{STAGES.map((st) => <th key={st}>{STATUS_LABEL[st]}</th>)}<th>Total</th></tr></thead>
              <tbody>{s.matrix.map((r) => <tr key={r.type}><th>{r.label}</th>{r.cells.map((n, i) => <td key={i}>{n || "–"}</td>)}<td><b>{r.cells.reduce((a, b) => a + b, 0)}</b></td></tr>)}</tbody>
              <tfoot><tr><th>Total</th>{s.byStage.map((x) => <td key={x.stage}><b>{x.n}</b></td>)}<td><b>{s.total}</b></td></tr></tfoot>
            </table>
          )}
        </section>

        {rows.length > 0 && (
          <section>
            <h2>The incidents</h2>
            <table>
              <thead><tr><th>Incident</th><th>Type</th><th>Became aware</th><th>People</th><th>Decision</th><th>Commissioner told</th><th>Stage</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.incident_id}>
                    <th><b>{r.code}</b><br /><span className="prt-muted">{r.title}</span></th>
                    <td>{TYPE_LABEL[r.incident_type] ?? r.incident_type}</td>
                    <td>{day.format(new Date(r.aware_at))}</td>
                    <td>{r.individuals_affected?.toLocaleString("en-MY") ?? "–"}</td>
                    <td>{decisionShort(r)}{r.decision && !r.decision_current ? " (out of date)" : ""}</td>
                    <td>{r.commissioner_sent_at ? `${day.format(new Date(r.commissioner_sent_at))}${toldLate(r) ? " (late)" : ""}` : "–"}</td>
                    <td>{STATUS_LABEL[r.status] ?? r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </>}
      <footer className="prt-foot">
        Confidential. Made by {me.fullName} on {stamp.format(new Date())} (Malaysian time). Incidents count in the month the business became aware of them.
        The system records information about personal data, never the data itself.
      </footer>
    </main>
  );
}
