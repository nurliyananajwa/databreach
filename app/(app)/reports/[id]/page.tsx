import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage, titleFor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/app/PageHeader";
import Icon from "@/components/app/hub/icons";
import { UUID } from "@/lib/action-state";
import { ROLE_LABEL, type Role } from "@/lib/roles";
import { REPORT_STATUS, at, buildReport, periodLong, scopeText, type SavedReport, type Snapshot } from "@/lib/saved-reports";
import { EditReport, ReviewReport } from "./ReportActions";

export const generateMetadata = titleFor("/reports", "Report");

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const db = await createClient();
  const [me, repQ] = await Promise.all([requirePage("/reports"), db.from("reports").select("*").eq("id", id).maybeSingle()]);
  if (!repQ.data) notFound();
  const rep = repQ.data as SavedReport & { snapshot: Snapshot };
  const ids = [rep.prepared_by, rep.approved_by].filter(Boolean) as string[];
  const { data: people } = await db.from("profiles").select("id, full_name, role").in("id", ids);
  const who = (pid: string | null) => {
    const p = people?.find((x) => x.id === pid);
    return p ? `${p.full_name}, ${ROLE_LABEL[p.role as Role]}` : "—";
  };
  const b = buildReport(rep.snapshot, rep);
  const st = REPORT_STATUS[rep.status];
  const canEdit = me.role === "dp_lead" && rep.status !== "approved";
  const canReview = me.role === "manager" && rep.status === "prepared" && rep.prepared_by !== me.id;
  const own = me.role === "manager" && rep.status === "prepared" && rep.prepared_by === me.id;

  return (
    <>
      <PageHeader
        eyebrow={<><Link href="/reports" className="inc-crumb">Reports</Link> / {rep.ref_no}</>}
        title={`Report ${rep.ref_no}`}
        meta={<><span><b>{st.label}</b></span><span>{periodLong(rep)}</span></>}
      />
      <main id="main" className="hub-main">
        <div className="inv-detail">
          <div className="inv-main">
            <section className="hub-card" aria-labelledby="ab-h">
              <h2 id="ab-h" className="inv-h"><Icon name="book" />About this report</h2>
              <dl className="rpt-facts">
                <dt>Period</dt><dd>{periodLong(rep)}</dd>
                <dt>Scope</dt><dd>{scopeText(rep)}</dd>
                <dt>Prepared by</dt><dd>{who(rep.prepared_by)} on {at(rep.prepared_at)}</dd>
                <dt>Data copied</dt><dd>{at(rep.snapshot.taken_at)}. Later changes to incidents do not change this report.</dd>
                <dt>Approved by</dt><dd>{rep.approved_by ? `${who(rep.approved_by)} on ${at(rep.approved_at!)}` : "Not yet approved"}</dd>
              </dl>
            </section>
            <section className="hub-card" aria-labelledby="kf-h">
              <h2 id="kf-h" className="inv-h"><Icon name="chart" />What it says</h2>
              <ul className="rpt-figs">
                <li><b>{b.figures.total}</b>breaches</li>
                <li><b>{b.figures.people.toLocaleString("en-MY")}</b>people affected</li>
                <li><b>{b.figures.onTime}</b>Commissioner told in time</li>
                <li className={b.figures.late ? "warn" : undefined}><b>{b.figures.late}</b>told late</li>
                <li><b>{b.figures.open}</b>still open</li>
              </ul>
              <p className="rpt-exec">{b.summary}</p>
              {b.findings.length > 0 && <><h3 className="rpt-h3">Findings</h3><ol className="rpt-find">{b.findings.map((x, i) => <li key={i}>{x}</li>)}</ol></>}
            </section>
            {!canEdit && (
              <section className="hub-card" aria-labelledby="rc-h">
                <h2 id="rc-h" className="inv-h"><Icon name="list" />Recommendations</h2>
                {rep.recommendations ? <div className="rpt-recs">{rep.recommendations.split(/\n+/).map((l, i) => <p key={i}>{l}</p>)}</div> : <p className="rpt-hint">None written.</p>}
              </section>
            )}
          </div>
          <aside className="inv-side">
            <section className="hub-card" aria-labelledby="st-h">
              <h2 id="st-h" className="inv-h"><Icon name="stamp" />Approval <span className={`inc-chip ${st.tone} rpt-chip`}>{st.label}</span></h2>
              {rep.status === "returned" && rep.review_note && <p className="rpt-note"><b>Sent back:</b> {rep.review_note}</p>}
              {rep.status === "approved" && <p className="rpt-hint">Approved reports are final. To change one, save a new report.</p>}
              {rep.status === "prepared" && me.role === "dp_lead" && <p className="rpt-hint">Waiting for the Manager.</p>}
              {canReview && <><p className="rpt-hint">Read the PDF first. Approving puts your name and the date in its sign-off.</p><ReviewReport id={rep.id} /></>}
              {own && <p className="rpt-hint">You prepared this report, so another Manager must approve it.</p>}
              <a href={`/reports/${rep.id}/print`} target="_blank" rel="noopener" className="hub-btn soft">Open the PDF</a>
            </section>
            {canEdit && (
              <section className="hub-card" aria-labelledby="ed-h">
                <h2 id="ed-h" className="inv-h"><Icon name="list" />Recommendations</h2>
                <EditReport id={rep.id} recommendations={rep.recommendations} returned={rep.status === "returned"} />
              </section>
            )}
          </aside>
        </div>
      </main>
    </>
  );
}
