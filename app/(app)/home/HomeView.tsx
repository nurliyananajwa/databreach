import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import Icon from "@/components/app/hub/icons";
import Avatar from "@/components/app/Avatar";
import { describeChange } from "@/lib/activity";
import type { HomeData } from "./page";
import { alertLabel } from "@/lib/incidents";
import Dashboard from "./Dashboard";
import LeadHome from "./LeadHome";
import StaffHome from "./StaffHome";
import "./staff.css";

// Home. The Compliance Officer and the Manager get the dashboard; ?panel=feed
// is their full activity list. Staff get StaffHome: report a breach (with the
// AI assistant's bar), what happens after, their reports and their tasks.

const kl = new Intl.DateTimeFormat("en-MY", { weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export default function HomeView({ me, d, panel }: { me: CurrentUser; d: HomeData; panel?: string }) {
  const lead = me.role !== "staff";
  if (me.role === "dp_lead" && panel !== "feed") return <LeadHome me={me} d={d} />;
  if (lead && panel !== "feed") return <Dashboard me={me} d={d} />;
  const failed = new Set<string>((d as { failed?: string[] }).failed ?? []);
  const now = Date.now();
  if (lead) return <Feed me={me} d={d} failed={failed} />;

  return <StaffHome me={me} d={d} />;
}

// The Compliance Officer's alerts, or the Manager's activity log, in full.
function Feed({ me, d, failed }: { me: CurrentUser; d: HomeData; failed: Set<string> }) {
  const manager = me.role === "manager";
  const title = manager ? "Activity log" : "Alerts";
  const broke = failed.has(manager ? "audit" : "alerts");
  return (
    <main id="main" className="dash sh-feedpage">
      <section className="dash-panel" aria-labelledby="feed-h">
        <div className="dash-ph"><div><h1 id="feed-h">{title}</h1><p>{manager ? "Locked: entries can never be edited" : "Deadlines and reminders for you"}</p></div>
          <div className="dash-pills"><Link href="/home" className="dash-pill sm"><Icon name="home" />Back to Home</Link>
            {manager && <Link href="/audit" className="dash-pill sm"><Icon name="list" />Full audit log</Link>}</div></div>
        {broke ? <p className="sh-quiet">Couldn&apos;t load this. Refresh the page to try again.</p> : (
          <ul className="dash-feedl sh-feed">
            {manager
              ? d.audit.slice(0, 20).map((a) => <li key={a.id}><Avatar name={a.actorName ?? undefined} /><span><b>{a.actor}</b> {lower(describeChange(a.table_name, a.action))}{a.times > 1 ? ` (×${a.times})` : ""}</span><time>{kl.format(new Date(a.created_at))}</time></li>)
              : d.alerts.slice(0, 20).map((a) => <li key={a.id} className={a.level !== "info" ? "urgent" : undefined}><i className="dot" /><span><b>{alertLabel(a)}</b> {a.message}</span><time>{kl.format(new Date(a.created_at))}</time></li>)}
          </ul>
        )}
        {!broke && (manager ? d.audit : d.alerts).length === 0 && <p className="sh-quiet">{manager ? "Quiet so far. Every change anyone makes is listed here." : "No alerts. You'll be reminded 24 hours and 6 hours before a deadline."}</p>}
      </section>
    </main>
  );
}
