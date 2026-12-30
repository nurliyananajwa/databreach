import { BREACH_STEPS, noNoticeIds, staffNow, stepOf } from "@/lib/steps";
import Link from "next/link";
import { requirePage, titleFor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import Icon from "@/components/app/hub/icons";
import "./my-reports.css";
import { TYPE_LABEL, type IncidentType } from "@/lib/incidents";

export const generateMetadata = titleFor("/my-reports", "My reports");

const kl = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });
// What the reporter is told comes from lib/steps (staffNow), the same sentence as on Home.
type Row = { id: string; code: string; title: string; status: string; incident_type: IncidentType; reported_at: string; needs_reassessment: boolean };
// Staff can't read decisions: a breach whose facts changed is back at Assess (as on Home).
const stepFor = (r: Row, noNotice: Set<string>) => stepOf(r.status, noNotice.has(r.id), r.needs_reassessment ? 1 : undefined);

export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const db = await createClient();
  const [me, sp] = await Promise.all([requirePage("/my-reports"), searchParams]);
  // Only your own reports (RLS also allows nothing else for Staff).
  const [{ data }, steps] = await Promise.all([
    db.from("incidents").select("id, code, title, status, incident_type, reported_at, needs_reassessment")
      .eq("reported_by", me.id).order("reported_at", { ascending: false }),
    db.rpc("my_report_steps"),
  ]);
  const noNotice = noNoticeIds(steps);
  const rows = (data ?? []) as Row[];
  const closedView = sp.view === "closed";
  const open = rows.filter((r) => r.status !== "closed");
  const closed = rows.filter((r) => r.status === "closed");
  const shown = closedView ? closed : open;

  // the four steps, and a fifth row for reports past Notify that are still being finished
  const byStep = [...BREACH_STEPS.map((st, k) => ({ short: `${k + 1}. ${st.short}`, label: st.label as string, n: open.filter((r) => stepFor(r, noNotice) === k).length })),
    { short: "Finishing", label: "The Commissioner has been told, or no notice is needed", n: open.filter((r) => stepFor(r, noNotice) >= 4).length }];
  // the newest report, whatever order the rows came in
  const last = rows.reduce<Row | undefined>((m, r) => (!m || r.reported_at > m.reported_at ? r : m), undefined);

  return (
    <main id="main" className="dash pg mr-pg">
      <section className="dash-panel pg-8" aria-labelledby="mr-top">
        <div className="dash-ph">
          <div><h1 id="mr-top">My reports</h1><p>The breaches you reported and where each one is now. Only you see this list.</p></div>
          <Link href="/report" className="dash-cta"><Icon name="plus" />Report a breach</Link>
        </div>
        <dl className="hub-stats il-stats mr-stats">
          <div className={open.length ? "run" : undefined}><dt>In progress</dt><dd>{open.length}</dd><small>being handled</small></div>
          <div className={closed.length ? "done" : undefined}><dt>Closed</dt><dd>{closed.length}</dd><small>finished</small></div>
          <div><dt>Last reported</dt><dd className="mr-date">{last ? kl.format(new Date(last.reported_at)).split(",")[0] : "–"}</dd><small>{last ? last.code : "nothing yet"}</small></div>
        </dl>
        <nav className="inv-views" aria-label="Views of this page">
          <Link href="/my-reports" scroll={false} className="dash-pill sm" aria-current={!closedView ? "page" : undefined}>Open<b>{open.length} in progress</b></Link>
          <Link href="/my-reports?view=closed" scroll={false} className="dash-pill sm" aria-current={closedView ? "page" : undefined}>Closed<b>{closed.length} finished</b></Link>
        </nav>
        <div className="inv-listh"><div><h2 id="mr-h">{closedView ? "Closed reports" : "Reports in progress"}<span>{shown.length}</span></h2><p>{closedView ? "Kept for at least two years" : "The Compliance Officer moves each one forward"}</p></div></div>
        {shown.length === 0 ? (
          <div className="sh-empty"><Icon name="inbox" /><b>{closedView ? "Nothing closed yet" : "Nothing in progress"}</b>
            <p>{closedView ? "Reports appear here once the Compliance Officer closes them." : "Reports you send appear here, with what is happening to them."}</p></div>
        ) : (
          <ul className="mr-list">
            {shown.map((r) => {
              const at = stepFor(r, noNotice);
              return (
                <li key={r.id}>
                  <div className="mr-head">
                    <span className={`reg-code-tag ${at >= 4 ? "done" : "ok"}`}>{r.code}</span>
                    <span className="pg-tag">{TYPE_LABEL[r.incident_type] ?? r.incident_type}</span>
                  </div>
                  <b className="mr-title">{r.title}</b>
                  <ol className="dash-steps" aria-label={at < 4 ? `Step ${at + 1} of 4: ${BREACH_STEPS[at].label}` : "All four steps done"}>
                    {BREACH_STEPS.map((s, i) => <li key={s.short} className={i < at ? "done" : i === at ? "now" : undefined}><i />{s.short}</li>)}
                  </ol>
                  <p className="mr-now">{staffNow(at, r.status === "closed", noNotice.has(r.id))}</p>
                  <small>Reported {kl.format(new Date(r.reported_at))}</small>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <div className="pg-4 pg-col">
        <section className="dash-panel" aria-labelledby="st-h">
          <div className="dash-ph"><div><h2 id="st-h">Where they are</h2><p>Your reports in progress, by step</p></div></div>
          <ol className="mr-steps-side">
            {byStep.map((st) => <li key={st.short} className={st.n ? "on" : undefined}><b>{st.n}</b><span><b>{st.short}</b><small>{st.label}</small></span></li>)}
          </ol>
        </section>
        <section className="dash-panel" aria-labelledby="mr-why">
          <div className="dash-ph"><div><h2 id="mr-why">Report early</h2><p>A report that turns out to be nothing is fine. The Compliance Officer has 72 hours from when the business found out.</p></div></div>
        </section>
      </div>
    </main>
  );
}
