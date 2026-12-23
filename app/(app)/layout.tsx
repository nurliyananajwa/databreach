import { BellLink } from "@/components/app/BellLink";
import "@fontsource-variable/manrope/wght.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
import "./hub.css";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { MENU, menuFor, ROLE_LABEL } from "@/lib/roles";
import { signOut } from "@/app/sign-in/actions";
import HubNav from "@/components/app/HubNav";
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
  const unread = ((unreadRows ?? []) as unknown as { incidents: { status: string } | null; deadlines: { status: string } | null }[])
    .filter((a) => a.incidents?.status !== "closed" && (!a.deadlines || a.deadlines.status === "open")).length;

  return (
    <div className="hub">
      <a href="#main" className="sr-only focus:not-sr-only">Skip to content</a>
      <div className="hub-frame">
      {/* The menu bar: a white panel at the top of the page frame. */}
      <div className="hub-top">
        <header className="hub-bar">
          <Link href="/home" className="hub-logo">
            <i><Icon name="shield" className="size-5" /></i>Data Breach System
          </Link>
          <HubNav items={items} />
          <div className="hub-me">
            <SearchButton items={searchable} actions={actions} markRead={markAllRead} />
            <BellLink unread={unread ?? 0} />
            <AccountMenu name={me.fullName} email={me.email} role={ROLE_LABEL[me.role]} signOut={signOut} />
          </div>
        </header>
      </div>
      {children}
      </div>
      <LiveUpdates userId={me.id} role={me.role} />
      {/* useSearchParams needs a Suspense boundary; the tour renders nothing until started */}
      <Suspense fallback={null}><Tour userId={me.id} role={me.role} /></Suspense>
      <Suspense fallback={null}><Motion /></Suspense>
    </div>
  );
}
