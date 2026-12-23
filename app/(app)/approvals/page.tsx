import Link from "next/link";
import Avatar from "@/components/app/Avatar";
import { requirePage, titleFor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/app/PageHeader";
import type { Tab } from "@/components/app/PageTabs";
import Icon from "@/components/app/hub/icons";
import { Empty } from "@/components/app/hub/ui";
import { klDateTime } from "@/lib/incidents";
import { NOTICE_NAME, type Notice } from "@/lib/notices";
import NoticeCard from "../incidents/NoticeCard";
import { periodLong } from "@/lib/saved-reports";

export const generateMetadata = titleFor("/approvals", "Approvals");

export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const db = await createClient();
  const [me, sp, noticesQ, peopleQ, incidentsQ, reportsQ] = await Promise.all([
    requirePage("/approvals"), searchParams,
    db.rpc("list_notices"),
    db.from("profiles").select("id, full_name"),
    db.from("incidents").select("id, aware_at"),
    db.from("reports").select("id, ref_no, period_from, period_to, prepared_by").eq("status", "prepared").order("prepared_at"),
  ]);
  const reports = (reportsQ.data ?? []).filter((r) => r.prepared_by !== me.id);
  const all = (noticesQ.data ?? []) as Notice[];
  const waiting = all.filter((n) => n.status === "pending_approval");
  // Done: everything a Manager has already handled, newest first.
  const done = all.filter((n) => n.status !== "pending_approval" && n.status !== "draft")
    .sort((a, b) => (b.approved_at ?? b.created_at).localeCompare(a.approved_at ?? a.created_at));
  const doneView = sp.view === "done";
  const names = Object.fromEntries((peopleQ.data ?? []).map((p) => [p.id as string, p.full_name as string]));
  const awareAt = new Map((incidentsQ.data ?? []).map((i) => [i.id as string, i.aware_at as string]));
  const kl = (iso: string) => klDateTime.format(new Date(iso));
  const now = Date.now();

  const tabs: Tab[] = [
    { href: "/approvals", icon: "stamp", title: "Waiting", sub: waiting.length + reports.length ? `${waiting.length + reports.length} for you` : "Nothing waiting", current: !doneView, warn: waiting.length + reports.length > 0 },
    { href: "/approvals?view=done", icon: "check", title: "Done", sub: `${done.filter((n) => n.status !== "returned").length} approved · ${done.filter((n) => n.status === "returned").length} sent back`, current: doneView },
  ];

  return (
    <>
      <PageHeader tabs={tabs} title="Approvals" intro="Notices waiting for you. Read each one, then approve it or send it back with a note. Approving does not send it." />
      <main id="main" className="hub-main">
        {!doneView && reports.length > 0 && (
          <section className="hub-card rpt-wait" aria-labelledby="rw-h">
            <h2 id="rw-h" className="inv-h"><Icon name="chart" />Reports waiting for you</h2>
            <ul className="rpt-list">
              {reports.map((r) => (
                <li key={r.id}><Link href={`/reports/${r.id}`}><b>{r.ref_no}</b><span>{periodLong(r)}</span></Link>
                  <small className="usr-who sm"><Avatar name={names[r.prepared_by ?? ""]} />Prepared by {names[r.prepared_by ?? ""] ?? "someone"}</small><span className="inc-chip blue">Open to approve</span></li>
              ))}
            </ul>
          </section>
        )}
        {noticesQ.error ? <p role="alert" className="hub-card">The notices could not be loaded. Please refresh the page.</p>
          : !doneView ? (
            waiting.length === 0 ? (
              <section className="hub-card hub-view"><Empty icon="stamp" title={reports.length ? "No notices waiting" : "Nothing waiting for you"} body="When the Compliance Officer sends a notice for approval, it appears here and in your bell." /></section>
            ) : (
              <div className="inv-detail">
                <div className="inv-main">
                  {waiting.map((n) => (
                    <NoticeCard key={n.id} recipient={n.recipient} notice={n} incidentId={n.incident_id} role="manager" canEdit={false} canStart={false}
                      awareAt={awareAt.get(n.incident_id) ?? n.created_at} names={names} now={now} showIncident />
                  ))}
                </div>
                <aside className="inv-side">
                  <section className="hub-card" aria-labelledby="ba-h">
                    <h2 id="ba-h" className="inv-h"><Icon name="check" />Before you approve</h2>
                    <ul className="ntc-ticks">
                      <li>Is every fact right?</li>
                      <li>Is anything missing that the reader needs?</li>
                      <li>Approving does not send it. The Compliance Officer sends it, then records it as sent.</li>
                    </ul>
                  </section>
                </aside>
              </div>
            )
          ) : (
            <section className="hub-card hub-view" aria-labelledby="d-h">
              <div className="hub-ch"><div><h2 id="d-h"><Icon name="check" />Notices you have handled</h2><p className="sub">Newest first</p></div></div>
              {done.length === 0 ? <Empty icon="check" title="Nothing yet" body="Approved and sent-back notices appear here." /> : (
                <ul className="inc-list">
                  {done.map((n) => (
                    <li key={n.id}>
                      <Link href={`/incidents/${n.incident_id}?tab=notices`}>
                        <span className="what"><b>{n.incident_code} · {NOTICE_NAME[n.recipient]}</b>
                          <small>{n.status === "returned" ? `Sent back: ${n.review_note ?? ""}` : `Approved by ${names[n.approved_by ?? ""] ?? "a former user"}${n.approved_at ? ` · ${kl(n.approved_at)}` : ""}`}</small></span>
                        <span className={`inc-chip${n.status === "returned" ? " hot" : n.status === "sent" ? " good" : ""}`}>{n.status === "sent" ? "Sent" : n.status === "returned" ? "Sent back" : "Approved, not sent yet"}</span>
                        <span />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
      </main>
    </>
  );
}
