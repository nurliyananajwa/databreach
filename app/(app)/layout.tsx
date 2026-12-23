import { BellLink } from "@/components/app/BellLink";
import "@fontsource-variable/outfit/wght.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
import "./hub.css";
import "./shell.css";
import "./home/dash.css";
import "./pages.css";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { MENU, menuFor, ROLE_LABEL } from "@/lib/roles";
import { signOut } from "@/app/sign-in/actions";
import PhoneMenu from "@/components/app/PhoneMenu";
import Rail, { PageName } from "@/components/app/Rail";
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
  // An alert stops counting once nothing can be done about it: its incident is
  // closed, or its deadline is no longer open. (It still shows on the page.)
  const { data: unreadRows } = await db.from("alerts").select("id, incidents(status), deadlines(status)").is("read_at", null).limit(200);
  // The team, as initials in the middle of the bar (RLS: lead roles may read profiles).
  const { data: teamRows } = me.role === "staff" ? { data: [] } : await db.from("profiles").select("id, full_name").eq("is_active", true).order("full_name").limit(12);
  const team = (teamRows ?? []) as { id: string; full_name: string }[];
  const unread = ((unreadRows ?? []) as unknown as { incidents: { status: string } | null; deadlines: { status: string } | null }[])
    .filter((a) => a.incidents?.status !== "closed" && (!a.deadlines || a.deadlines.status === "open")).length;

  return (
    <div className="hub">
      <a href="#main" className="sr-only focus:not-sr-only">Skip to content</a>
      {/* The frame: a slim icon rail on the left, a bar of pills on top, the page below. */}
      <div className="dash-shell">
        <aside className="rail">
          <Link href="/home" className="rail-logo" aria-label="Data Breach System, Home" data-tip="Data Breach System"><Icon name="shield" /></Link>
          <Rail items={items} />
          <Link href="/settings" className="rail-foot" aria-label="Settings" data-tip="Settings"><Icon name="gear" /></Link>
        </aside>
        <div className="dash-col">
          <header className="dash-top">
            <PhoneMenu items={items} />
            <span className="dash-name">Data Breach System</span>
            <PageName items={searchable} />
            <SearchButton items={searchable} actions={actions} markRead={markAllRead} />
            {team.length > 0 ? (
              <div className="dash-team" aria-label={`Team: ${team.map((t) => t.full_name).join(", ")}`}>
                <span className="dash-stack">{team.slice(0, 4).map((t) => <Avatar key={t.id} name={t.full_name} />)}{team.length > 4 && <span className="dash-av more">+{team.length - 4}</span>}</span>
                <small>{team.length} {team.length === 1 ? "person" : "people"} on the team</small>
              </div>
            ) : <span className="dash-gap" />}
            <div className="dash-me">
              <Link href="/report" className="dash-add" data-tour="report"><Icon name="plus" />Report a breach</Link>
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
