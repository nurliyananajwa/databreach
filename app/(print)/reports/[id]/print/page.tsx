import "./print.css";
import { notFound } from "next/navigation";
import { requirePage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { UUID } from "@/lib/action-state";
import { CRITERIA, CRITERION_ORDER, STATUS_LABEL, TYPE_LABEL } from "@/lib/incidents";
import { ROLE_LABEL, type Role } from "@/lib/roles";
import { STAGES } from "@/lib/reports";
import { at, buildReport, day, periodLong, scopeText, whenLong, type SavedReport, type Snapshot } from "@/lib/saved-reports";
import PrintNow from "./PrintNow";

export const metadata = { title: "Personal Data Breach Report · Data Breach System" };

const DECISION: Record<string, string> = {
  "Notify the Commissioner and the people affected": "Commissioner and individuals",
  "Notify the Commissioner only": "Commissioner only",
  "Register only": "Register only",
};
const CRIT_SHORT: Partial<Record<keyof typeof CRITERIA, string>> = { FINANCIAL_LOSS: "Financial loss", PHYSICAL_PROPERTY: "Physical harm or property" };

// The printed report, built only from the frozen copy saved with the report.
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const db = await createClient();
  const [, repQ] = await Promise.all([requirePage("/reports"), db.from("reports").select("*").eq("id", id).maybeSingle()]);
  if (!repQ.data) notFound();
  const rep = repQ.data as SavedReport & { snapshot: Snapshot };
  const ids = [rep.prepared_by, rep.approved_by].filter(Boolean) as string[];
  const { data: people } = await db.from("profiles").select("id, full_name, role").in("id", ids);
  const person = (pid: string | null) => people?.find((p) => p.id === pid);
  const prep = person(rep.prepared_by), appr = person(rep.approved_by);
  const s = rep.snapshot;
  const b = buildReport(s, rep);
  const f = b.figures;
  const approved = rep.status === "approved";
  // page margin text: the reference changes per report, so it is written here
  const margins = `@media print { @page { @top-right { content: "CONFIDENTIAL"; font: bold 8px Arial; letter-spacing: .1em; }
    @bottom-left { content: "${rep.ref_no} · Personal Data Breach Report${approved ? "" : " · DRAFT, NOT APPROVED"}"; font: 8px Arial; color: #555; }
    @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 8px Arial; color: #555; } }
    @page :first { @top-right { content: none; } @bottom-left { content: none; } @bottom-right { content: none; } } }`;
  let n = 0;
  const sec = (title: string) => `${++n}. ${title}`;

  return (
    <main className="prt">
      <style>{margins}</style>
      <PrintNow />

      <section className="prt-cover">
        <div className="top">
          <svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#17213a" /><rect x="7" y="5.5" width="15" height="19" rx="2" fill="none" stroke="#fff" strokeWidth="2.2" /><path d="M10.5 11h8M10.5 15h5" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" /><circle cx="22" cy="22" r="6.5" fill="#b3261e" stroke="#17213a" strokeWidth="1.5" /><path d="M22 18.8V22l2.1 1.4" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" fill="none" /></svg>
          <div><div className="org">{s.org_name}</div><div className="sys">Data Breach System</div></div>
        </div>
        <div className="mid">
          <h1>PERSONAL DATA BREACH REPORT</h1>
          <div className="period">{periodLong(rep)}</div>
          {!approved && <div className="draft">DRAFT · NOT YET APPROVED</div>}
        </div>
        <table><tbody>
          <tr><td>Reference</td><td>{rep.ref_no}</td></tr>
          <tr><td>Scope</td><td>{scopeText(rep)}</td></tr>
          <tr><td>Prepared for</td><td>Management, {s.org_name}</td></tr>
          <tr><td>Prepared by</td><td>{prep ? `${prep.full_name}, ${ROLE_LABEL[prep.role as Role]}` : "—"}</td></tr>
          <tr><td>Date of report</td><td>{whenLong(rep.prepared_at)}</td></tr>
          <tr><td>Status</td><td>{approved && appr ? `Approved by ${appr.full_name} on ${whenLong(rep.approved_at!)}` : "Not yet approved"}</td></tr>
        </tbody></table>
        <div className="conf">CONFIDENTIAL · FOR INTERNAL USE ONLY</div>
      </section>

      <h2 className="first">Executive summary</h2>
      <div className="exec"><p>{b.summary}</p></div>

      <h2>{sec("Purpose and scope")}</h2>
      <p>This report summarises the personal data breaches recorded by {s.org_name} during the reporting period, the assessment of each against the notification criteria, and the notifications made. It covers {scopeText(rep).replace("All incident types", "all incident types")}. Figures are taken from the breach register as it stood on {at(s.taken_at)}.</p>

      <h2>{sec("Legal basis")}</h2>
      <p>Under the Personal Data Protection Act 2010, as amended by the Personal Data Protection (Amendment) Act 2024 (Act A1727), and the Commissioner’s Guideline on Data Breach Notification:</p>
      <table className="t"><thead><tr><th>Duty</th><th>Requirement</th></tr></thead><tbody>
        <tr><td>Notify the Commissioner</td><td>Within 72 hours of becoming aware of a breach that causes or is likely to cause significant harm, or that affects more than 1,000 people.</td></tr>
        <tr><td>Notify affected individuals</td><td>Within 7 days of notifying the Commissioner, where significant harm is likely.</td></tr>
        <tr><td>Additional information</td><td>May be provided in phases within 30 days of the first notification.</td></tr>
        <tr><td>Breach register</td><td>Every breach, notified or not, is recorded and kept for at least two years.</td></tr>
      </tbody></table>

      <h2>{sec("Key figures")}</h2>
      <table className="t"><tbody>
        <tr><td>Breaches recorded</td><td className="n">{f.total}</td><td>Commissioner notified within 72 hours</td><td className="n">{f.onTime}</td></tr>
        <tr><td>Open / closed</td><td className="n">{f.open} / {f.total - f.open}</td><td>Commissioner notified after 72 hours</td><td className="n">{f.late}</td></tr>
        <tr><td>People affected (estimated)</td><td className="n">{f.people.toLocaleString("en-MY")}</td><td>Individuals notified</td><td className="n">{f.peopleNeeded ? `${f.peopleTold} of ${f.peopleNeeded}` : "None required"}</td></tr>
        <tr><td>Involving sensitive data</td><td className="n">{f.sensitive}</td><td>Recorded in the register only</td><td className="n">{f.registerOnly}</td></tr>
      </tbody></table>

      <h2>{sec("Findings")}</h2>
      {b.findings.length ? <ol className="find">{b.findings.map((x, i) => <li key={i}>{x}</li>)}</ol>
        : <p>No late or outstanding notifications were found for this period.</p>}

      {b.rows.length > 0 && <>
        <div className="keep">
          <h2>{sec("Notification timeline")}</h2>
          <table className="t"><thead><tr><th>Ref.</th><th>Became aware</th><th>72-hour deadline</th><th>Commissioner notified</th><th>Time taken</th><th>Result</th><th>Individuals notified</th></tr></thead><tbody>
            {b.timeline.map((x) => (
              <tr key={x.r.incident_id}>
                <td className="nw">{x.r.code}</td><td className="nw">{at(x.r.aware_at)}</td>
                {"note" in x ? <td colSpan={5} className="muted">{x.note}</td> : <>
                  <td className="nw">{x.deadline}</td><td className="nw">{x.sent ?? "—"}</td><td className="nw">{x.took ?? "—"}</td>
                  <td className={x.result === "On time" ? undefined : "late"}>{x.result}</td><td className="nw">{x.people}</td>
                </>}
              </tr>
            ))}
          </tbody></table>
        </div>

        <div className="keep">
          <h2>{sec("Incidents by type and stage")}</h2>
          <table className="t"><thead><tr><th>Type</th>{STAGES.map((st) => <th key={st}>{STATUS_LABEL[st]}</th>)}<th>Total</th></tr></thead>
            <tbody>
              {b.matrix.map((r) => <tr key={r.label}><td>{r.label}</td>{r.cells.map((c, i) => <td key={i} className="c">{c || "–"}</td>)}<td className="c"><b>{r.cells.reduce((a, c) => a + c, 0)}</b></td></tr>)}
              {b.matrix.length > 1 && <tr><td><b>Total</b></td>{b.stageTotals.map((c, i) => <td key={i} className="c"><b>{c || "–"}</b></td>)}<td className="c"><b>{f.total}</b></td></tr>}
            </tbody></table>
          {b.otherTypes > 0 && !rep.incident_type && <p className="muted">No breaches of the other {b.otherTypes === 1 ? "type" : `${["", "one", "two", "three", "four", "five", "six"][b.otherTypes]} types`} were recorded.</p>}
        </div>

        <div className="keep">
          <h2>{sec("Personal data affected")}</h2>
          {b.data.length ? (
            <table className="t"><thead><tr><th>Category</th><th>Data fields exposed</th><th>Breaches</th></tr></thead><tbody>
              {b.data.map((d) => <tr key={d.label}><td>{d.label}</td><td>{d.names.join(", ")}</td><td className="c">{d.breaches}</td></tr>)}
            </tbody></table>
          ) : <p>No data fields were recorded for these breaches.</p>}
        </div>

        <div className="keep">
          <h2>{sec("Actions and outstanding work")}</h2>
          {b.actions.length ? (
            <table className="t"><thead><tr><th>Ref.</th><th>Action</th><th>Assigned to</th><th>Due</th><th>Status</th></tr></thead><tbody>
              {b.actions.map((t, i) => (
                <tr key={i}><td className="nw">{t.code}</td><td>{t.title}</td><td>{t.assignee ?? "Not assigned"}</td><td className="nw">{t.due_at ? day(t.due_at) : "—"}</td>
                  <td className={t.completed_at ? "nw" : "nw late"}>{t.completed_at ? `Done ${day(t.completed_at)}` : "Outstanding"}</td></tr>
              ))}
            </tbody></table>
          ) : <p>No actions were recorded for these breaches.</p>}
        </div>
      </>}

      <div className="keep">
        <h2>{sec("Recommendations")}</h2>
        <div className="box">{rep.recommendations ? rep.recommendations.split(/\n+/).map((l, i) => <p key={i}>{l}</p>) : <p className="muted">None.</p>}</div>
      </div>

      <div className="keep">
        <h2>{sec("Sign-off")}</h2>
        <div className="sign">
          <div><b>Prepared by</b>
            <div className="stamp">Prepared in the system on {at(rep.prepared_at)}</div>
            <dl><dt>Name</dt><dd>{prep?.full_name ?? "—"}</dd><dt>Role</dt><dd>{prep ? ROLE_LABEL[prep.role as Role] : "—"}</dd><dt>Date</dt><dd>{whenLong(rep.prepared_at)}</dd></dl>
          </div>
          <div><b>Approved by</b>
            {approved && appr ? <>
              <div className="stamp">Approved in the system on {at(rep.approved_at!)}</div>
              <dl><dt>Name</dt><dd>{appr.full_name}</dd><dt>Role</dt><dd>{ROLE_LABEL[appr.role as Role]}</dd><dt>Date</dt><dd>{whenLong(rep.approved_at!)}</dd></dl>
            </> : <>
              <div className="stamp none">Not yet approved</div>
              <dl><dt>Name</dt><dd>—</dd><dt>Role</dt><dd>Manager</dd><dt>Date</dt><dd>—</dd></dl>
            </>}
          </div>
        </div>
      </div>

      {b.rows.length > 0 && <>
        <h2 className="appx">Appendix A: Incident list</h2>
        <table className="t"><thead><tr><th>No.</th><th>Ref.</th><th>Description</th><th>Type</th><th>Date aware</th><th>People</th><th>Decision</th><th>Stage</th></tr></thead><tbody>
          {b.rows.map((r, i) => (
            <tr key={r.incident_id}><td>{i + 1}</td><td className="nw">{r.code}</td><td>{r.title}</td><td>{TYPE_LABEL[r.incident_type] ?? r.incident_type}</td>
              <td className="nw">{day(r.aware_at)}</td><td className="n">{r.individuals_affected?.toLocaleString("en-MY") ?? "—"}</td>
              <td>{r.decision_current && r.decision ? DECISION[r.decision] ?? r.decision : "Not decided yet"}</td><td>{STATUS_LABEL[r.status] ?? r.status}</td></tr>
          ))}
        </tbody></table>

        <h2>Appendix B: Notification assessment</h2>
        <table className="t"><thead><tr><th>Ref.</th>{CRITERION_ORDER.map((c) => <th key={c}>{CRIT_SHORT[c] ?? CRITERIA[c]}</th>)}<th>Decision and reason</th></tr></thead><tbody>
          {b.assessment.map(({ r, cells }) => (
            <tr key={r.incident_id}><td className="nw">{r.code}</td>
              {cells.map((c, i) => <td key={i} className="c">{c === "met" ? <b>Yes</b> : c === "not_met" ? "No" : c === "needs_judgement" ? "To judge" : "—"}</td>)}
              <td>{r.decision_current && r.decision ? <>{r.decision}.{r.decision_reason && <> “{r.decision_reason}”</>}</> : "Not decided yet."}</td></tr>
          ))}
        </tbody></table>
        <p className="muted">The first four criteria are worked out by the system from the confirmed facts; the last two are answered by the Compliance Officer with a reason. The decision is always made by a person.</p>
      </>}
    </main>
  );
}
