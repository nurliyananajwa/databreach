import Link from "next/link";
import Avatar from "@/components/app/Avatar";
import { requirePage, titleFor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import Icon from "@/components/app/hub/icons";
import { klDateTime } from "@/lib/incidents";
import { NOTICE_NAME, needsApproval, type Notice } from "@/lib/notices";
import NoticeCard from "../incidents/NoticeCard";
import { periodLong } from "@/lib/saved-reports";
import "./approvals.css";

export const generateMetadata = titleFor("/approvals", "Approvals");

const H = 3.6e6;
// time left on the 72-hour Commissioner deadline, in the colours used everywhere
function timeLeft(awareAt: string, now: number) {
  const left = new Date(awareAt).getTime() + 72 * H - now;
  if (left <= 0) {
    // as on every other page: hours up to 4 days, then days
    const late = Math.ceil(-left / H);
    return { tone: "late", text: late >= 96 ? `${Math.floor(late / 24)} days overdue` : `${late} h overdue` };
  }
  const h = Math.floor(left / H);
  return { tone: h < 24 ? "warn" : "run", text: h >= 48 ? `${Math.floor(h / 24)} days left` : `${h} h left` };
}

export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const db = await createClient();
  const [me, sp, noticesQ, peopleQ, incidentsQ, reportsQ] = await Promise.all([
    requirePage("/approvals"), searchParams,
    db.rpc("list_notices"),
    db.from("profiles").select("id, full_name"),
    db.from("incidents").select("id, aware_at"),
    db.from("reports").select("id, ref_no, period_from, period_to, prepared_by, prepared_at").eq("status", "prepared").order("prepared_at"),
  ]);
  const reports = (reportsQ.data ?? []).filter((r) => r.prepared_by !== me.id);
  const all = (noticesQ.data ?? []) as Notice[];
  const waiting = all.filter((n) => n.status === "pending_approval");
  // Done: what a Manager has handled, newest first. Only the Commissioner notice
  // goes through approval; one sent without approval (under 6 hours left) was
  // never handled here, so it is left out too.
  const done = all.filter((n) => needsApproval(n.recipient) && n.status !== "pending_approval" && n.status !== "draft" && (n.approved_by || n.status === "returned"))
    .sort((a, b) => (b.approved_at ?? b.created_at).localeCompare(a.approved_at ?? a.created_at));
  const returned = done.filter((n) => n.status === "returned").length;
  const doneView = sp.view === "done";
  const names = Object.fromEntries((peopleQ.data ?? []).map((p) => [p.id as string, p.full_name as string]));
  const awareAt = new Map((incidentsQ.data ?? []).map((i) => [i.id as string, i.aware_at as string]));
  const kl = (iso: string) => klDateTime.format(new Date(iso));
  const now = Date.now();
  const forYou = waiting.length + reports.length;
  // who has had notices approved or sent back, for the side panel
  const byPerson = [...done.reduce((m, n) => {
    const who = n.approved_by ? names[n.approved_by] ?? "A former user" : null;
    if (who) m.set(who, (m.get(who) ?? 0) + 1);
    return m;
  }, new Map<string, number>())].sort((a, b) => b[1] - a[1]);

  return (
    <main id="main" className="dash pg apv-pg">
      <section className="dash-panel pg-8" aria-labelledby="apv-top">
        <div className="dash-ph">
          <div><h1 id="apv-top">Approvals</h1><p>Notices and reports waiting for you. Read each one, then approve it or send it back with a note. Approving does not send it.</p></div>
        </div>
        <dl className="hub-stats il-stats">
          <div className={waiting.length ? "run" : undefined}><dt>Notices waiting</dt><dd>{waiting.length}</dd><small>{waiting.length ? "for you" : "none"}</small></div>
          <div className={reports.length ? "run" : undefined}><dt>Reports waiting</dt><dd>{reports.length}</dd><small>{reports.length ? "for you" : "none"}</small></div>
          <div className={done.length - returned ? "done" : undefined}><dt>Approved</dt><dd>{done.length - returned}</dd><small>notices</small></div>
          <div><dt>Sent back</dt><dd>{returned}</dd><small>with a note</small></div>
        </dl>
        <nav className="inv-views" aria-label="Views of this page">
          <Link href="/approvals" scroll={false} className={`dash-pill sm${forYou ? " warn" : ""}`} aria-current={!doneView ? "page" : undefined}>Waiting<b>{forYou ? `${forYou} for you` : "Nothing waiting"}</b></Link>
          <Link href="/approvals?view=done" scroll={false} className="dash-pill sm" aria-current={doneView ? "page" : undefined}>Done<b>{done.length}</b></Link>
        </nav>

        {noticesQ.error ? <p role="alert" className="pg-quiet">The notices could not be loaded. Please refresh the page.</p>
          : !doneView ? <>
            {reports.length > 0 && <>
              <div className="inv-listh"><div><h2>Reports waiting for you<span>{reports.length}</span></h2><p>Saved by the Compliance Officer</p></div></div>
              <ul className="rpt-cards apv-reports">
                {reports.map((r) => (
                  <li key={r.id}><Link href={`/reports/${r.id}`}>
                    <span className="rpt-ref"><b>{r.ref_no}</b><span className="pg-tag run">Open to approve</span></span>
                    <span className="rpt-period">{periodLong(r)}</span>
                    <small className="usr-who sm"><Avatar name={names[r.prepared_by ?? ""]} />Prepared by {names[r.prepared_by ?? ""] ?? "someone"}</small>
                  </Link></li>
                ))}
              </ul>
            </>}
            <div className="inv-listh"><div><h2>Notices waiting for you<span>{waiting.length}</span></h2><p>Oldest deadline first</p></div></div>
            {waiting.length === 0 ? (
              <div className="sh-empty"><Icon name="stamp" /><b>{reports.length ? "No notices waiting" : "Nothing waiting for you"}</b><p>When the Compliance Officer sends a notice for approval, it appears here and in your bell.</p></div>
            ) : (
              <div className="apv-notices">
                {waiting.map((n) => (
                  <NoticeCard key={n.id} recipient={n.recipient} notice={n} incidentId={n.incident_id} role="manager" canEdit={false} canStart={false}
                    awareAt={awareAt.get(n.incident_id) ?? n.created_at} names={names} now={now} showIncident />
                ))}
              </div>
            )}
          </> : <>
            <div className="inv-listh"><div><h2>Notices you have handled<span>{done.length}</span></h2><p>Newest first</p></div></div>
            {done.length === 0 ? <div className="sh-empty"><Icon name="check" /><b>Nothing yet</b><p>Approved and sent-back notices appear here.</p></div> : (
              <ul className="apv-done">
                {done.map((n) => (
                  <li key={n.id}>
                    <Link href={`/incidents/${n.incident_id}?tab=notices`}>
                      <span className="reg-code-tag">{n.incident_code}</span>
                      <span className="apv-what"><b>{NOTICE_NAME[n.recipient]}</b>
                        <small>{n.status === "returned" ? `Sent back: ${n.review_note ?? ""}` : `Approved by ${names[n.approved_by ?? ""] ?? "a former user"}${n.approved_at ? ` · ${kl(n.approved_at)}` : ""}`}</small></span>
                      <span className={`pg-tag${n.status === "returned" ? " warn" : n.status === "sent" ? " done" : " run"}`}>{n.status === "sent" ? "Sent" : n.status === "returned" ? "Sent back" : "Approved, not sent yet"}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </>}
      </section>

      <div className="pg-4 pg-col">
        {waiting.length > 0 && (
          <section className="dash-panel" aria-labelledby="tl-h">
            <div className="dash-ph"><div><h2 id="tl-h">Time left</h2><p>The 72 hours to tell the Commissioner, for each notice waiting</p></div></div>
            <ul className="apv-left">
              {waiting.map((n) => {
                const t = timeLeft(awareAt.get(n.incident_id) ?? n.created_at, now);
                return <li key={n.id}><span><b>{n.incident_code}</b><small>{NOTICE_NAME[n.recipient]}</small></span><span className={`pg-tag ${t.tone}`}>{t.text}</span></li>;
              })}
            </ul>
          </section>
        )}
        <section className="dash-panel" aria-labelledby="ba-h">
          <div className="dash-ph"><div><h2 id="ba-h">Before you approve</h2><p>Three things to check</p></div></div>
          <ul className="pg-ticks">
            <li><Icon name="check" />Is every fact right?</li>
            <li><Icon name="check" />Is anything missing that the reader needs?</li>
            <li><Icon name="check" />Approving does not send it. The Compliance Officer sends it, then records it as sent.</li>
          </ul>
        </section>
        {byPerson.length > 0 && (
          <section className="dash-panel" aria-labelledby="by-h">
            <div className="dash-ph"><div><h2 id="by-h">Handled by</h2><p>Notices approved or sent back, per Manager</p></div></div>
            <ul className="pg-feed">
              {byPerson.map(([who, k]) => <li key={who}><Avatar name={who} /><span><b>{who}</b><small>{k} notice{k === 1 ? "" : "s"}</small></span></li>)}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
