import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage, titleFor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import Avatar from "@/components/app/Avatar";
import { UUID } from "@/lib/action-state";
import { ROLE_LABEL, type Role } from "@/lib/roles";
import { REPORT_STATUS, at, periodLong, type SavedReport, type Snapshot } from "@/lib/saved-reports";
import "../../../(print)/reports/[id]/print/print.css";
import ReportDocument from "../../../(print)/reports/[id]/print/ReportDocument";
import { EditReport, ReviewReport } from "./ReportActions";

const TAG = { blue: "run", hot: "late", good: "done" } as const;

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
    <main id="main" className="dash pg rpd-pg">
      <section className="dash-panel pg-8" aria-labelledby="rpd-top">
        <p className="pg-crumb"><Link href="/reports">Reports</Link> / <span>{rep.ref_no}</span></p>
        <div className="dash-ph">
          <div><h1 id="rpd-top">Report {rep.ref_no}</h1><p>{periodLong(rep)}</p></div>
          <a href={`/reports/${rep.id}/print`} target="_blank" rel="noopener" className="dash-pill">Print or save as PDF</a>
        </div>
        <article className="rpt-paper" aria-label={`Report ${rep.ref_no}`}>
          <div className="prt prt-embed"><ReportDocument rep={rep} prep={person(rep.prepared_by)} appr={person(rep.approved_by)} /></div>
        </article>
      </section>
      <div className="pg-4 pg-col rpd-side">
        <section className="dash-panel" aria-labelledby="st-h">
          <div className="dash-ph"><div><h2 id="st-h">Approval</h2><p>Where this report is</p></div><span className={`pg-tag ${TAG[st.tone as keyof typeof TAG]}`}>{st.label}</span></div>
          <dl className="pg-facts">
            <div><dt>Prepared</dt><dd className="usr-who sm"><Avatar name={person(rep.prepared_by)?.full_name} />{who(rep.prepared_by)}, {at(rep.prepared_at)}</dd></div>
            <div><dt>Data as of</dt><dd>{at(rep.snapshot.taken_at)}</dd></div>
            {rep.approved_by && <div><dt>Approved</dt><dd className="usr-who sm"><Avatar name={person(rep.approved_by)?.full_name} />{who(rep.approved_by)}, {at(rep.approved_at!)}</dd></div>}
          </dl>
          {rep.status === "returned" && rep.review_note && <p className="rpt-note"><b>Sent back:</b> {rep.review_note}</p>}
          {rep.status === "approved" && <p className="rpt-hint">Approved reports are final. To change one, save a new report.</p>}
          {rep.status === "prepared" && me.role === "dp_lead" && <p className="rpt-hint">Waiting for the Manager.</p>}
          {canReview && <><p className="rpt-hint">Read the report on the left. Approving puts your name and the date in its sign-off.</p><ReviewReport id={rep.id} /></>}
          {own && <p className="rpt-hint">You prepared this report, so another Manager must approve it.</p>}
        </section>
        {canEdit && (
          <section className="dash-panel" aria-labelledby="ed-h">
            <div className="dash-ph"><div><h2 id="ed-h">Recommendations</h2><p>Printed at the end of the report</p></div></div>
            <EditReport id={rep.id} recommendations={rep.recommendations} returned={rep.status === "returned"} />
          </section>
        )}
      </div>
    </main>
  );
}
