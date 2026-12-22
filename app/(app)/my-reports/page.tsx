import { BREACH_STEPS, noNoticeIds, stepOf } from "@/lib/steps";
import Link from "next/link";
import { requirePage, titleFor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/app/PageHeader";
import type { Tab } from "@/components/app/PageTabs";
import Icon from "@/components/app/hub/icons";
import { Empty } from "@/components/app/hub/ui";
import { TYPE_LABEL, type IncidentType } from "@/lib/incidents";

export const generateMetadata = titleFor("/my-reports", "My reports");

const kl = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });
// What each stage means for the person who reported it.
// What the reporter is told at each status (the steps themselves come from lib/steps).
const NOW: Record<string, string> = {
  reported: "The Compliance Officer is confirming what data was exposed",
  assessing: "The Compliance Officer is assessing the harm",
  decided: "A decision is recorded. Anyone who must be told is being notified",
  notified: "The Commissioner has been told. Anyone else who must be told comes next",
  follow_up: "Everyone who had to be told has been told",
  closed: "Closed. Nothing more to do",
};

type Row = { id: string; code: string; title: string; status: string; incident_type: IncidentType; reported_at: string };

export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const db = await createClient();
  const [me, sp] = await Promise.all([requirePage("/my-reports"), searchParams]);
  // Only your own reports (RLS also allows nothing else for Staff).
  const [{ data }, steps] = await Promise.all([
    db.from("incidents").select("id, code, title, status, incident_type, reported_at")
      .eq("reported_by", me.id).order("reported_at", { ascending: false }),
    db.rpc("my_report_steps"),
  ]);
  const noNotice = noNoticeIds(steps);
  const rows = (data ?? []) as Row[];
  const closedView = sp.view === "closed";
  const open = rows.filter((r) => r.status !== "closed");
  const closed = rows.filter((r) => r.status === "closed");
  const shown = closedView ? closed : open;

  const tabs: Tab[] = [
    { href: "/my-reports", icon: "inbox", title: "Open", sub: `${open.length} in progress`, current: !closedView },
    { href: "/my-reports?view=closed", icon: "check", title: "Closed", sub: `${closed.length} finished`, current: closedView },
  ];

  return (
    <>
      <PageHeader tabs={tabs} title="My reports" intro="The breaches you reported and where each one is now. Only you see this list."
        action={{ href: "/report", label: "Report a breach" }} />
      <main id="main" className="hub-main">
        <section className="hub-card hub-view" aria-labelledby="mr-h">
          <div className="hub-ch"><div>
            <h2 id="mr-h"><Icon name="inbox" />{closedView ? "Closed reports" : "Reports in progress"}</h2>
            <p className="sub">{closedView ? "Kept for at least two years" : "The Compliance Officer moves each one forward"}</p>
          </div></div>
          {shown.length === 0 ? (
            <Empty icon="inbox" title={closedView ? "Nothing closed yet" : "Nothing in progress"}
              body={closedView ? "Reports appear here once the Compliance Officer closes them." : "Reports you send appear here, with what is happening to them."} />
          ) : (
            <ul className="mr-list">
              {shown.map((r) => {
                const at = stepOf(r.status, noNotice.has(r.id));
                return (
                  <li key={r.id}>
                    <div className="mr-top">
                      <span className="code">{r.code}</span>
                      <b>{r.title}</b>
                      <span className="mr-type">{TYPE_LABEL[r.incident_type] ?? r.incident_type}</span>
                    </div>
                    <ol className="mr-steps" aria-label={at < 4 ? `Step ${at + 1} of 4: ${BREACH_STEPS[at].label}` : "All four steps done"}>
                      {BREACH_STEPS.map((s, i) => <li key={s.short} className={i < at ? "done" : i === at ? "now" : undefined}>{s.short}</li>)}
                    </ol>
                    <p className="mr-now">{r.status === "decided" && noNotice.has(r.id) ? "Decided: nobody needs to be told" : NOW[r.status] ?? NOW.reported}. <span>Reported {kl.format(new Date(r.reported_at))}</span></p>
                  </li>
                );
              })}
            </ul>
          )}
          <Link href="/report" className="hub-back">Report another breach</Link>
        </section>
      </main>
    </>
  );
}
