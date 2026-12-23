import Link from "next/link";
import Avatar from "@/components/app/Avatar";
import { requirePage, titleFor } from "@/lib/auth";
import SaveReport from "./SaveReport";
import { REPORT_STATUS, periodLong, type SavedReport } from "@/lib/saved-reports";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/app/PageHeader";
import Icon from "@/components/app/hub/icons";
import { Card, Empty, Meter } from "@/components/app/hub/ui";
import CountUp from "@/components/app/hub/CountUp";
import BarChart from "@/components/app/BarChart";
import { INCIDENT_TYPES, STATUS_LABEL, TYPE_LABEL } from "@/lib/incidents";
import { decisionShort, toldLate, type RegisterRow } from "@/lib/register";
import { STAGES, filterText, inReport, monthLabel, readReportFilters, reportQuery, summarise } from "@/lib/reports";

export const generateMetadata = titleFor("/reports", "Reports");

const kl = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const db = await createClient();
  const [me, sp, regQ, savedQ, peopleQ] = await Promise.all([requirePage("/reports"), searchParams, db.rpc("breach_register"),
    db.from("reports").select("id, ref_no, period_from, period_to, status, prepared_by, prepared_at, approved_at").order("prepared_at", { ascending: false }).limit(12),
    db.from("profiles").select("id, full_name")]);
  const saved = (savedQ.data ?? []) as Pick<SavedReport, "id" | "ref_no" | "period_from" | "period_to" | "status" | "prepared_by" | "prepared_at" | "approved_at">[];
  const names = Object.fromEntries((peopleQ.data ?? []).map((p) => [p.id as string, p.full_name as string]));
  const f = readReportFilters(sp);
  const rows = inReport((regQ.data ?? []) as RegisterRow[], f);
  const s = summarise(rows, f);
  const q = reportQuery(f);
  const many = s.months.length > 12;

  return (
    <>
      <PageHeader title="Reports" intro="Incidents by type and stage for a period of up to three years. Save one as a report for the Manager to approve, then print it as a PDF." />
      <main id="main" className="hub-main">
        <div className="hub-grid reports-grid">
          <section className="hub-card rpt-wide rpt-bar" aria-labelledby="f-h">
            <h2 id="f-h" className="sr-only">Choose the report</h2>
            <form method="get" className="reg-filters rpt-filters">
              <div className="inv-field"><label htmlFor="from">From</label><input id="from" type="month" name="from" defaultValue={f.from} required /></div>
              <div className="inv-field"><label htmlFor="to">To</label><input id="to" type="month" name="to" defaultValue={f.to} required /></div>
              <div className="inv-field"><label htmlFor="type">Type</label>
                <select id="type" name="type" defaultValue={f.type}><option value="">Every type</option>{INCIDENT_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select></div>
              <div className="inv-field"><label htmlFor="stage">Stage</label>
                <select id="stage" name="stage" defaultValue={f.stage}><option value="">Every stage</option>{STAGES.map((st) => <option key={st} value={st}>{STATUS_LABEL[st]}</option>)}</select></div>
              <button type="submit" className="hub-btn soft">Show</button>
              <span className="rpt-dl">
                <a href={`/reports/csv${q}`} className="hub-btn soft" download>Download CSV</a>
              </span>
            </form>
            <p className="reg-note">Showing {filterText(f)}. {f.rangeLimited && "The selected period was shortened to the latest 36 months. "}Incidents count in the month the business became aware of them. Times are Malaysian time.</p>
          </section>

          <section className="hub-card rpt-wide rpt-saved" aria-labelledby="sv-h">
            <div className="hub-ch">
              <div><h2 id="sv-h"><Icon name="book" />Saved reports</h2><p className="sub">{me.role === "dp_lead" ? "Save this view as a report. The Manager approves it, then it prints with the sign-off filled in." : "Reports from the Compliance Officer. Open one to approve it or send it back."}</p></div>
              {me.role === "dp_lead" && !regQ.error && <SaveReport filters={f} showing={filterText(f)} />}
            </div>
            {saved.length === 0 ? <p className="rpt-none">No saved reports yet.</p> : (
              <ul className="rpt-list">
                {saved.map((r) => (
                  <li key={r.id}>
                    <Link href={`/reports/${r.id}`}><b>{r.ref_no}</b><span>{periodLong(r)}</span></Link>
                    <small className="usr-who sm"><Avatar name={names[r.prepared_by ?? ""]} />Prepared by {names[r.prepared_by ?? ""] ?? "someone"} on {kl.format(new Date(r.prepared_at))}{r.approved_at && ` · approved ${kl.format(new Date(r.approved_at))}`}</small>
                    <span className={`inc-chip ${REPORT_STATUS[r.status].tone}`}>{REPORT_STATUS[r.status].label}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {regQ.error ? <p role="alert" className="hub-card rpt-wide hub-msg-err">The report could not be loaded. Please refresh the page.</p> : <>
            <Card icon="alert" title="Incidents" sub="In this report" delay={0.05}>
              <p className="hub-big"><CountUp value={s.total} /><small>incident{s.total === 1 ? "" : "s"}</small></p>
              <div className="hub-legend"><span>Open: {s.open}</span><span>Closed: {s.total - s.open}</span></div>
              <Meter value={s.total - s.open} max={s.total} label={`${s.total - s.open} of ${s.total} closed`} />
            </Card>
            <Card icon="clock" title="Commissioner told in time" sub="Within 72 hours of becoming aware" delay={0.1}>
              <p className="hub-big">{s.needed ? <><CountUp value={s.onTime} /><small>of {s.needed} required</small></> : <small>No confirmed requirement</small>}</p>
              <div className="hub-legend"><span className={s.late ? "warn" : undefined}>Late: {s.late}</span><span>Not yet: {s.notYet}</span></div>
              {s.undecided > 0 && <p>Decision pending or out of date: {s.undecided}</p>}
              <Meter value={s.onTime} max={s.needed} label={s.needed ? `${s.onTime} of ${s.needed} told in time` : "No confirmed requirement"} />
            </Card>
            <Card icon="person" title="People affected" sub="Best estimates, added up" delay={0.15}>
              <p className="hub-big">{s.allPending ? <small>Awaiting estimate</small> : <><CountUp value={s.people} /><small>people{s.pendingLabel && " in known estimates"}</small></>}</p>
              {s.pendingLabel && <p>{s.pendingLabel}</p>}
              <div className="hub-legend"><span className={s.sensitive ? "warn" : undefined}>Sensitive data: {s.sensitive}</span><span>Register only: {s.registerOnly}</span></div>
              <Meter value={s.sensitive} max={s.total} label={`${s.sensitive} of ${s.total} incidents exposed sensitive data`} />
            </Card>
            <section className="hub-card rpt-side" style={{ animationDelay: ".2s" }} aria-labelledby="st-h">
              <div className="hub-ch"><div><h2 id="st-h"><Icon name="list" />By stage</h2><p className="sub">Where each incident is now</p></div></div>
              <ul className="rpt-stages">
                {s.byStage.map((x) => (
                  <li key={x.stage}>
                    <span>{x.label}</span>
                    <span className="rpt-track" aria-hidden="true"><i style={{ width: `${s.total ? (x.n / s.total) * 100 : 0}%` }} /></span>
                    <b>{x.n}</b>
                  </li>
                ))}
              </ul>
            </section>

            {s.total === 0 ? (
              <section className="hub-card rpt-wide"><Empty icon="chart" title="No incidents in this report" body="Choose a longer period, or another type or stage." /></section>
            ) : <>
              <section className="hub-card rpt-wide" style={{ animationDelay: ".25s" }} aria-labelledby="m-h">
                <div className="hub-ch"><div><h2 id="m-h"><Icon name="chart" />Incidents by month</h2><p className="sub">By the month the business became aware</p></div></div>
                <BarChart title="Incidents by month" labels={s.months.map((m) => monthLabel(m, many))} values={s.byMonth} />
              </section>
              <section className="hub-card rpt-half" style={{ animationDelay: ".3s" }} aria-labelledby="t-h">
                <div className="hub-ch"><div><h2 id="t-h"><Icon name="chart" />By type</h2><p className="sub">What kind of breach</p></div></div>
                <BarChart title="Incidents by type" horizontal height={330} labels={s.byType.map((x) => x.label)} values={s.byType.map((x) => x.n)} />
              </section>
              <section className="hub-card rpt-half" style={{ animationDelay: ".35s" }} aria-labelledby="x-h">
                <div className="hub-ch"><div><h2 id="x-h"><Icon name="list" />Type and stage</h2><p className="sub">How many of each type are at each stage</p></div></div>
                <div className="rpt-scroll">
                  <table className="rpt-matrix">
                    <thead><tr><th scope="col">Type</th>{STAGES.map((st) => <th key={st} scope="col">{STATUS_LABEL[st]}</th>)}<th scope="col">Total</th></tr></thead>
                    <tbody>
                      {s.matrix.map((r) => (
                        <tr key={r.type}><th scope="row">{r.label}</th>{r.cells.map((n, i) => <td key={i} className={n ? undefined : "zero"}>{n}</td>)}<td><b>{r.cells.reduce((a, b) => a + b, 0)}</b></td></tr>
                      ))}
                    </tbody>
                    <tfoot><tr><th scope="row">Total</th>{s.byStage.map((x) => <td key={x.stage}><b>{x.n}</b></td>)}<td><b>{s.total}</b></td></tr></tfoot>
                  </table>
                </div>
              </section>
              <section className="hub-card rpt-wide" style={{ animationDelay: ".4s" }} aria-labelledby="l-h">
                <div className="hub-ch"><div><h2 id="l-h"><Icon name="book" />The incidents</h2><p className="sub">Newest first</p></div></div>
                <table className="reg-table">
                  <thead><tr><th scope="col">Incident</th><th scope="col">Type</th><th scope="col">Decision</th><th scope="col">Commissioner told</th><th scope="col">Stage</th></tr></thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.incident_id}>
                        <th scope="row"><Link href={`/incidents/${r.incident_id}`}>{r.code}</Link><span className="reg-title">{r.title}</span>
                          <small>aware {kl.format(new Date(r.aware_at))}{r.individuals_affected !== null && ` · ${r.individuals_affected.toLocaleString("en-MY")} people`}</small></th>
                        <td data-label="Type">{TYPE_LABEL[r.incident_type] ?? r.incident_type}</td>
                        <td data-label="Decision">{decisionShort(r)}{r.decision && !r.decision_current && <small className="inc-hot">Out of date</small>}</td>
                        <td data-label="Commissioner told">{r.commissioner_sent_at ? <>{kl.format(new Date(r.commissioner_sent_at))}{toldLate(r) && <> <span className="inc-chip hot reg-late">late</span></>}</> : "—"}</td>
                        <td data-label="Stage">{STATUS_LABEL[r.status] ?? r.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </>}
          </>}
        </div>
      </main>
    </>
  );
}
