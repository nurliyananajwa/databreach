import Link from "next/link";
import { alertHref, alertLabel, type AlertKind } from "@/lib/incidents";
import type { Role } from "@/lib/roles";
import Icon, { type IconName } from "@/components/app/hub/icons";
import { markAllRead } from "./actions";
import "./notifications.css";

const kl = new Intl.DateTimeFormat("en-MY", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });

export type Alert = { id: string; message: string; level: string; kind: AlertKind; incident_id: string | null; report_id: string | null; read_at: string | null; created_at: string };

// A deadline that has passed is red, one under 24 hours is amber (as on the
// incident page and Home); everything else is a plain tile.
const tone = (a: Alert) => (a.kind !== "deadline" ? "" : a.level === "overdue" ? "late" : a.level === "warning" ? "warn" : "");
const ICON: Record<AlertKind, IconName> = {
  deadline: "clock", new_report: "alert", task: "check", approval: "stamp", returned: "pen", approved: "stamp",
  report_approval: "chart", report_approved: "chart", report_returned: "chart",
};
const GROUPS: { label: string; kinds: AlertKind[] }[] = [
  { label: "Deadlines", kinds: ["deadline"] },
  { label: "New breach reports", kinds: ["new_report"] },
  { label: "Tasks", kinds: ["task"] },
  { label: "Notices to approve or approved", kinds: ["approval", "approved", "returned"] },
  { label: "Saved reports", kinds: ["report_approval", "report_approved", "report_returned"] },
];
// Who gets which alert, as the database triggers send them (migrations 16 to 18).
const TOLD: Record<Role, string[]> = {
  dp_lead: [
    "Someone reports a breach",
    "A notice you sent for approval is approved or sent back",
    "A saved report is approved or sent back",
    "24 hours and 6 hours before each deadline, and when it passes",
    "A task is given to you, or a task you gave is done",
  ],
  manager: [
    "A notice or a saved report is waiting for your approval",
    "A Commissioner notice is sent without approval",
    "A deadline passes, or a notice waiting for you is due within 24 hours",
    "A breach is reported and no Compliance Officer can take it",
    "A task is given to you",
  ],
  staff: ["A task is given to you"],
};

// Draws the Notifications page. Kept apart from page.tsx (which loads the
// data) so it can also be checked with sample alerts.
export default function NotificationsView({ alerts, role }: { alerts: Alert[]; role: Role }) {
  const unread = alerts.filter((a) => !a.read_at);
  const read = alerts.filter((a) => a.read_at);
  const late = unread.filter((a) => tone(a) === "late").length;
  const soon = unread.filter((a) => tone(a) === "warn").length;
  const groups = GROUPS.map((g) => ({ ...g, n: alerts.filter((a) => g.kinds.includes(a.kind)).length })).filter((g) => g.n > 0);

  const list = (items: Alert[]) => (
    <ul className="ntf-list">
      {items.map((a) => {
        const href = alertHref(a);
        return (
          <li key={a.id} className={`ntf ${tone(a)}${a.read_at ? " is-read" : ""}`}>
            <span className="ntf-ic" aria-hidden="true"><Icon name={ICON[a.kind] ?? "bell"} /></span>
            <span className="ntf-body">
              <span className="ntf-meta"><b>{alertLabel(a)}{!a.read_at && <span className="sr-only"> (unread)</span>}</b><time dateTime={a.created_at}>{kl.format(new Date(a.created_at))}</time></span>
              <span className="ntf-msg">{a.message}</span>
            </span>
            {href && <Link href={href} className="ntf-go">Open<span className="sr-only">: {a.message}</span></Link>}
          </li>
        );
      })}
    </ul>
  );

  return (
    <main id="main" className="dash pg ntf-pg">
      <section className="dash-panel pg-8" aria-labelledby="ntf-top">
        <div className="dash-ph">
          <div><h1 id="ntf-top">Notifications</h1><p>Deadline reminders and things that need you. Newest first.</p></div>
          {unread.length > 0 && (
            <form action={markAllRead}><button type="submit" className="dash-pill">Mark all as read ({unread.length})</button></form>
          )}
        </div>
        <dl className="hub-stats il-stats">
          <div className={unread.length ? "run" : undefined}><dt>Unread</dt><dd>{unread.length}</dd><small>{unread.length ? "need a look" : "all caught up"}</small></div>
          <div className={late ? "late" : undefined}><dt>Deadline passed</dt><dd>{late}</dd><small>unread</small></div>
          <div className={soon ? "warn" : undefined}><dt>Under 24 hours</dt><dd>{soon}</dd><small>unread</small></div>
          <div><dt>Read</dt><dd>{read.length}</dd><small>kept here</small></div>
        </dl>

        {alerts.length === 0 ? (
          <div className="sh-empty"><Icon name="bell" /><b>No notifications</b><p>You&apos;ll be told when something needs you. See the list on the right.</p></div>
        ) : <>
          {unread.length > 0 && <><div className="inv-listh"><h2>Unread<span>{unread.length}</span></h2></div>{list(unread)}</>}
          {read.length > 0 && <><div className="inv-listh"><h2>Earlier<span>{read.length}</span></h2><p>Already read</p></div>{list(read)}</>}
        </>}
      </section>

      <div className="pg-4 pg-col">
        {groups.length > 0 && (
          <section className="dash-panel" aria-labelledby="k-h">
            <div className="dash-ph"><div><h2 id="k-h">What they are about</h2><p>The latest {alerts.length} notifications</p></div></div>
            <dl className="pg-bars">
              {groups.map((g) => <div key={g.label}><dt>{g.label}</dt><dd>{g.n}</dd><i aria-hidden="true"><b style={{ width: `${(g.n / alerts.length) * 100}%` }} /></i></div>)}
            </dl>
          </section>
        )}
        <section className="dash-panel" aria-labelledby="w-h">
          <div className="dash-ph"><div><h2 id="w-h">You are told when</h2><p>Here and on the bell at the top</p></div></div>
          <ul className="pg-ticks">{TOLD[role].map((t) => <li key={t}><Icon name="check" />{t}</li>)}</ul>
        </section>
      </div>
    </main>
  );
}
