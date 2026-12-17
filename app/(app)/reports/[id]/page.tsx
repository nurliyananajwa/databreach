import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage, titleFor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/app/PageHeader";
import Icon from "@/components/app/hub/icons";
import { UUID } from "@/lib/action-state";
import { ROLE_LABEL, type Role } from "@/lib/roles";
import { REPORT_STATUS, at, periodLong, type SavedReport, type Snapshot } from "@/lib/saved-reports";
import "../../../(print)/reports/[id]/print/print.css";
import ReportDocument from "../../../(print)/reports/[id]/print/ReportDocument";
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
  const person = (pid: string | null) => people?.find((x) => x.id === pid);
  const who = (pid: string | null) => {
    const p = person(pid);
    return p ? `${p.full_name}, ${ROLE_LABEL[p.role as Role]}` : "—";
  };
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
            <article className="hub-card rpt-paper" aria-label={`Report ${rep.ref_no}`}>
              <div className="prt prt-embed"><ReportDocument rep={rep} prep={person(rep.prepared_by)} appr={person(rep.approved_by)} /></div>
            </article>
          </div>
          <aside className="inv-side">
            <section className="hub-card" aria-labelledby="st-h">
              <h2 id="st-h" className="inv-h"><Icon name="stamp" />Approval <span className={`inc-chip ${st.tone} rpt-chip`}>{st.label}</span></h2>
              <dl className="rpt-facts">
                <dt>Prepared</dt><dd>{who(rep.prepared_by)}, {at(rep.prepared_at)}</dd>
                <dt>Data as of</dt><dd>{at(rep.snapshot.taken_at)}</dd>
                {rep.approved_by && <><dt>Approved</dt><dd>{who(rep.approved_by)}, {at(rep.approved_at!)}</dd></>}
              </dl>
              {rep.status === "returned" && rep.review_note && <p className="rpt-note"><b>Sent back:</b> {rep.review_note}</p>}
              {rep.status === "approved" && <p className="rpt-hint">Approved reports are final. To change one, save a new report.</p>}
              {rep.status === "prepared" && me.role === "dp_lead" && <p className="rpt-hint">Waiting for the Manager.</p>}
              {canReview && <><p className="rpt-hint">Read the report on the left. Approving puts your name and the date in its sign-off.</p><ReviewReport id={rep.id} /></>}
              {own && <p className="rpt-hint">You prepared this report, so another Manager must approve it.</p>}
              <a href={`/reports/${rep.id}/print`} target="_blank" rel="noopener" className="hub-btn soft">Print or save as PDF</a>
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
