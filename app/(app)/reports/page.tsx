import Link from "next/link";
import Avatar from "@/components/app/Avatar";
import { requirePage, titleFor } from "@/lib/auth";
import SaveReport from "./SaveReport";
import { REPORT_STATUS, periodLong, type SavedReport } from "@/lib/saved-reports";
import { createClient } from "@/lib/supabase/server";
import Icon from "@/components/app/hub/icons";
import { KindColumns } from "@/components/app/Charts";
import { KIND_GROUPS } from "@/lib/kinds";
import { INCIDENT_TYPES, STATUS_LABEL, TYPE_LABEL } from "@/lib/incidents";
import { decisionShort, isUndecided, toldLate, type RegisterRow } from "@/lib/register";
import { STAGES, filterText, inReport, monthLabel, namedPeriods, readReportFilters, reportQuery, summarise } from "@/lib/reports";
import "./reports.css";

export const generateMetadata = titleFor("/reports", "Reports");

const kl = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });
const TAG = { blue: "run", hot: "late", good: "done" } as const;
// the stage each incident is at, in the colours used on the incident page
const STAGE_TONE: Record<string, string> = { reported: "wait", assessing: "wait", decided: "run", notified: "run", follow_up: "run", closed: "done" };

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
  const periods = namedPeriods();
  const named = periods.find((x) => x.from === f.from && x.to === f.to);
  const many = s.months.length > 12;
  const lead = me.role === "dp_lead";
  // An out-of-date decision no longer stands, so it counts as not decided.
  const kindOf = (r: RegisterRow) => (isUndecided(r) ? "Not decided or out of date" : decisionShort(r));
  const decisions = (["Commissioner and people", "Commissioner only", "Register only", "Not decided or out of date"] as const)
    .map((label, i) => ({ label, n: rows.filter((r) => kindOf(r) === label).length, tone: ["run2", "run", "", "warn"][i] }));
  const types = s.byType.filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  const hit = rows.filter((r) => r.individuals_affected !== null).sort((a, b) => b.individuals_affected! - a.individuals_affected!).slice(0, 6);
  const most = Math.max(1, ...hit.map((r) => r.individuals_affected!));
  const waiting = saved.filter((r) => r.status === "prepared").length;

  return (
    <main id="main" className="dash pg rpt-pg">
      <div className="pg-top">
        <div><h1 id="rpt-top">Reports</h1><p>Incidents by type and stage for a period of up to three years. {lead ? "Save one as a report for the Manager to approve, then print it as a PDF." : "Open a saved report to approve it or send it back."}</p></div>
        <a href={`/reports/csv${q}`} className="dash-pill" download><Icon name="arrow" />Download CSV</a>
      </div>
      <section className="dash-panel pg-8" aria-labelledby="rpt-top">

        <nav className="rpt-spans" aria-label="Period">
          {periods.map((x) => <Link key={x.label} href={`/reports${reportQuery({ ...f, from: x.from, to: x.to })}`} className="dash-pill sm" aria-current={x === named ? "page" : undefined}>{x.label}</Link>)}
        </nav>
        {/* keyed, so that picking a period by name also fills in its months */}
        <form key={q} method="get" className="reg-filters rpt-filters">
          <div className="inv-field"><label htmlFor="from">From</label><input id="from" type="month" name="from" defaultValue={f.from} required /></div>
          <div className="inv-field"><label htmlFor="to">To</label><input id="to" type="month" name="to" defaultValue={f.to} required /></div>
          <div className="inv-field"><label htmlFor="type">Type</label>
            <select id="type" name="type" defaultValue={f.type}><option value="">Every type</option>{INCIDENT_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select></div>
          <div className="inv-field"><label htmlFor="stage">Stage</label>
            <select id="stage" name="stage" defaultValue={f.stage}><option value="">Every stage</option>{STAGES.map((st) => <option key={st} value={st}>{STATUS_LABEL[st]}</option>)}</select></div>
          <button type="submit" className="hub-btn soft">Show</button>
        </form>
        <p className="reg-note">Showing {named && <>{named.label.toLowerCase()}, </>}<b>{filterText(f)}</b>. {f.rangeLimited && "The selected period was shortened to the latest 36 months. "}Incidents count in the month the business became aware of them. Times are Malaysian time.</p>

        {regQ.error ? <p role="alert" className="pg-quiet">The report could not be loaded. Please refresh the page.</p> : <>
          <dl className="hub-stats il-stats">
            <div><dt>Incidents</dt><dd>{s.total}</dd><small>{s.open} open · {s.total - s.open} closed</small></div>
            <div className={s.late ? "late" : s.needed && s.onTime === s.needed ? "done" : undefined}>
              <dt>Commissioner told in time</dt>
              {s.needed ? <><dd>{s.onTime}</dd><small>of {s.needed} required{s.late ? ` · ${s.late} late` : ""}{s.notYet ? ` · ${s.notYet} not yet` : ""}</small></> : <><dd>0</dd><small>none required yet</small></>}
            </div>
            <div className="stack"><dt>People affected</dt>{s.allPending ? <><dd>–</dd><small>awaiting estimate</small></> : <><dd>{s.people.toLocaleString("en-MY")}</dd><small>{s.pendingLabel || "best estimates"}</small></>}</div>
            <div className={s.sensitive ? "sens" : undefined}><dt>Sensitive data</dt><dd>{s.sensitive}</dd><small>of {s.total} incidents</small></div>
          </dl>

          {s.total === 0 ? (
            <div className="sh-empty"><Icon name="chart" /><b>No incidents in this report</b><p>Choose a longer period, or another type or stage.</p></div>
          ) : <>
            <section className="rpt-tile rpt-months" aria-labelledby="m-h">
              <h2 id="m-h">Incidents by month<small>by the month the business became aware, split by kind</small></h2>
              <div className="rpt-kinds">
                <KindColumns dense={many} kinds={[...KIND_GROUPS]} months={s.months.map((m, k) => ({ label: monthLabel(m, many), now: k === s.months.length - 1, n: s.byMonth[k], parts: KIND_GROUPS.map((g) => ({ key: g.key, n: s.byMonthKind[k][g.key] })) }))} />
              </div>
            </section>

            <div className="rpt-two">
              <section className="rpt-tile" aria-labelledby="t-h">
                <h2 id="t-h">By type<small>{types.length} of {INCIDENT_TYPES.length} types seen</small></h2>
                <dl className="rpt-bars">
                  {types.map((x) => (
                    <div key={x.type}><dt>{x.label}</dt><dd>{x.n} of {s.total}</dd><i aria-hidden="true"><b style={{ width: `${(x.n / s.total) * 100}%` }} /></i></div>
                  ))}
                </dl>
              </section>
              <section className="rpt-tile" aria-labelledby="st-h">
                <h2 id="st-h">By stage<small>where each incident is now</small></h2>
                <ul className="rpt-stages">
                  {s.byStage.map((x) => (
                    <li key={x.stage} className={x.n ? STAGE_TONE[x.stage] : "zero"}>
                      <span>{x.label}</span>
                      <span className="rpt-track" aria-hidden="true"><i style={{ width: `${(x.n / s.total) * 100}%` }} /></span>
                      <b>{x.n}</b>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            <section className="rpt-tile" aria-labelledby="x-h">
              <h2 id="x-h">Type and stage<small>how many of each type are at each stage</small></h2>
              <div className="rpt-scroll">
                <table className="rpt-matrix">
                  <thead><tr><th scope="col">Type</th>{STAGES.map((st) => <th key={st} scope="col">{STATUS_LABEL[st]}</th>)}<th scope="col">Total</th></tr></thead>
                  <tbody>
                    {s.matrix.map((r) => (
                      <tr key={r.type}><th scope="row">{r.label}</th>{r.cells.map((n, i) => <td key={i} className={n ? "has" : "zero"}>{n}</td>)}<td><b>{r.cells.reduce((a, b) => a + b, 0)}</b></td></tr>
                    ))}
                  </tbody>
                  <tfoot><tr><th scope="row">Total</th>{s.byStage.map((x) => <td key={x.stage}><b>{x.n}</b></td>)}<td><b>{s.total}</b></td></tr></tfoot>
                </table>
              </div>
            </section>

            <section className="rpt-tile" aria-labelledby="l-h">
              <h2 id="l-h">The incidents<small>newest first</small></h2>
              <ul className="rpt-incs">
                {rows.map((r) => (
                  <li key={r.incident_id}>
                    <Link href={`/incidents/${r.incident_id}`} className={`reg-code-tag ${toldLate(r) ? "hot" : STAGE_TONE[r.status] === "done" ? "done" : ""}`}>{r.code}</Link>
                    <span><b>{r.title}</b><small>{TYPE_LABEL[r.incident_type] ?? r.incident_type} · aware {kl.format(new Date(r.aware_at))}{r.individuals_affected !== null && ` · ${r.individuals_affected.toLocaleString("en-MY")} people`}</small></span>
                    <span className="rpt-told"><small>Commissioner</small>{r.commissioner_sent_at ? <>{kl.format(new Date(r.commissioner_sent_at))}{toldLate(r) && <span className="pg-tag late">late</span>}</> : "—"}</span>
                    <span className="pg-tag">{STATUS_LABEL[r.status] ?? r.status}</span>
                  </li>
                ))}
              </ul>
            </section>
          </>}
        </>}
      </section>

      <div className="pg-4 pg-col">
        <section className="dash-panel rpt-saved" aria-labelledby="sv-h">
          <div className="dash-ph"><div><h2 id="sv-h">Saved reports</h2><p>{lead ? "The Manager approves each one; it then prints with the sign-off filled in." : waiting ? `${waiting} waiting for your approval` : "Nothing is waiting for you"}</p></div></div>
          {lead && !regQ.error && <SaveReport filters={f} showing={filterText(f)} />}
          {saved.length === 0 ? <p className="pg-quiet">No saved reports yet.</p> : (
            <ul className="rpt-cards">
              {saved.map((r) => (
                <li key={r.id}>
                  <Link href={`/reports/${r.id}`}>
                    <span className="rpt-ref"><b>{r.ref_no}</b><span className={`pg-tag ${TAG[REPORT_STATUS[r.status].tone as keyof typeof TAG]}`}>{REPORT_STATUS[r.status].label}</span></span>
                    <span className="rpt-period">{periodLong(r)}</span>
                    <small className="usr-who sm"><Avatar name={names[r.prepared_by ?? ""]} />{names[r.prepared_by ?? ""] ?? "Someone"} · {kl.format(new Date(r.prepared_at))}{r.approved_at && ` · approved ${kl.format(new Date(r.approved_at))}`}</small>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        {!regQ.error && s.total > 0 && (
          <section className="dash-panel" aria-labelledby="dc-h">
            <div className="dash-ph"><div><h2 id="dc-h">How each was decided</h2><p>Who had to be told, for the incidents in this report</p></div></div>
            <ul className="reg-kinds">
              {decisions.map((d) => <li key={d.label} className={d.n ? d.tone : "zero"}><b>{d.n}</b>{d.label}</li>)}
            </ul>
          </section>
        )}
        {!regQ.error && hit.length > 0 && (
          <section className="dash-panel" aria-labelledby="pp-h">
            <div className="dash-ph"><div><h2 id="pp-h">People affected</h2><p>Best estimate for each incident, largest first</p></div></div>
            <dl className="pg-bars rpt-ppl">
              {hit.map((r) => (
                <div key={r.incident_id} className={r.sensitive ? "sens" : undefined}><dt>{r.code} · {r.title}</dt><dd>{r.individuals_affected!.toLocaleString("en-MY")}</dd><i aria-hidden="true"><b style={{ width: `${(r.individuals_affected! / most) * 100}%` }} /></i></div>
              ))}
            </dl>
            {rows.length > hit.length && <p className="pg-quiet">{rows.length - hit.length} with no estimate yet</p>}
          </section>
        )}
      </div>
    </main>
  );
}
