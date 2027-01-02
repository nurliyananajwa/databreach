import { BellLink } from "@/components/app/BellLink";
import { countUnread } from "@/lib/unread";
import "@fontsource-variable/hanken-grotesk/wght.css";
import "./hub.css";
import "./shell.css";
import "./home/dash.css";
import "./pages.css";
import "./look.css";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { MENU, menuFor, ROLE_LABEL } from "@/lib/roles";
import { signOut } from "@/app/sign-in/actions";
import PhoneMenu from "@/components/app/PhoneMenu";
import Rail from "@/components/app/Rail";
import Avatar from "@/components/app/Avatar";
import Icon from "@/components/app/hub/icons";
import AccountMenu from "@/components/app/AccountMenu";
import SearchButton, { type Action } from "@/components/app/SearchButton";
import { markAllRead } from "@/app/(app)/notifications/actions";
import LiveUpdates from "@/components/app/LiveUpdates";
import Tour from "@/components/app/Tour";
import { Suspense } from "react";
import Motion from "@/components/app/Motion";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await getCurrentUser();
  const items = menuFor(me.role).map(({ href, label }) => ({ href, label }));
  // Search lists every page this role may open, including ones not in the menu.
  const searchable = MENU.filter((m) => m.roles.includes(me.role)).map(({ href, label }) => ({ href, label }));
  const actions: Action[] = [
    ...(me.role === "manager" ? [{ label: "Invite someone", icon: "users", href: "/users?view=invites#invite-heading" } as Action] : []),
    { label: "Mark all notifications as read", icon: "bell", run: "markRead" },
    { label: "Show the How it works tour", icon: "log", run: "tour" },
  ];
  // Unread notifications for the bell (RLS: only this person's own alerts).
  const db = await createClient();
  // Same rule as Home: see lib/unread.ts.
  // The team, as initials in the middle of the bar (RLS: lead roles may read profiles).
  const { data: teamRows } = me.role === "staff" ? { data: [] } : await db.from("profiles").select("id, full_name").eq("is_active", true).order("full_name").limit(12);
  const team = (teamRows ?? []) as { id: string; full_name: string }[];
  // The numbers in the side menu (RLS: Staff see only their own tasks).
  const head = { count: "exact" as const, head: true };
  const [unread, tasks, open, notices, reports] = await Promise.all([
    countUnread(db, me.role === "staff"),
    db.from("tasks").select("id", head).is("completed_at", null),
    me.role === "staff" ? { count: 0 } : db.from("incidents").select("id", head).neq("status", "closed"),
    me.role === "manager" ? db.from("notifications").select("id", head).eq("status", "pending_approval") : { count: 0 },
    me.role === "manager" ? db.from("reports").select("id", head).eq("status", "prepared") : { count: 0 },
  ]);
  const counts = { "/tasks": tasks.count ?? 0, "/incidents": open.count ?? 0, "/approvals": (notices.count ?? 0) + (reports.count ?? 0) };

  return (
    <div className="hub">
      <a href="#main" className="sr-only focus:not-sr-only">Skip to content</a>
      {/* The cloud sky, then one window of clear glass: the side menu on the
          glass, and the page on a brighter sheet beside it. */}
      <div className="sky" aria-hidden="true" />
      <div className="dash-shell">
        <aside className="rail">
          <Link href="/home" className="rail-logo" data-tip="Data Breach System"><i><Icon name="shield" /></i><span className="rail-l">Data Breach System</span></Link>
          <Rail items={items} counts={counts} />
          {team.length > 0 && (
            <div className="dash-team" aria-label={`Team: ${team.map((t) => t.full_name).join(", ")}`}>
              <span className="dash-stack">{team.slice(0, 4).map((t) => <Avatar key={t.id} name={t.full_name} />)}{team.length > 4 && <span className="dash-av more">+{team.length - 4}</span>}</span>
              <small>{team.length} {team.length === 1 ? "person" : "people"}</small>
            </div>
          )}
          <Link href="/settings" className="rail-i rail-foot" data-tip="Settings"><Icon name="gear" /><span className="rail-l">Settings</span></Link>
        </aside>
        <div className="dash-col">
          <header className="dash-top">
            <PhoneMenu items={items} />
            <span className="dash-name">Data Breach System</span>
            <div className="dash-me">
              <Link href="/report" className="dash-add"><Icon name="plus" /><span>Report a breach</span></Link>
              <SearchButton staff={me.role === "staff"} items={searchable} actions={actions} markRead={markAllRead} />
              <BellLink unread={unread ?? 0} />
              <AccountMenu name={me.fullName} email={me.email} role={ROLE_LABEL[me.role]} signOut={signOut} />
            </div>
          </header>
          {children}
        </div>
      </div>
      <LiveUpdates userId={me.id} role={me.role} />
      {/* useSearchParams needs a Suspense boundary; the tour renders nothing until started */}
      <Suspense fallback={null}><Tour userId={me.id} role={me.role} /></Suspense>
      <Suspense fallback={null}><Motion /></Suspense>
    </div>
  );
}
