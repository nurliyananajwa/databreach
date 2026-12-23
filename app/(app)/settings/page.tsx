import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { ROLE_JOB, ROLE_LABEL, menuFor } from "@/lib/roles";
import Avatar from "@/components/app/Avatar";
import Icon, { PAGE_ICON } from "@/components/app/hub/icons";
import SettingsView from "./SettingsView";
import "./settings.css";

export const metadata = { title: "Settings | Data Breach System" };

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const [me, sp] = await Promise.all([requirePage("/settings"), searchParams]);
  const look = sp.tab === "appearance";
  return (
    <main id="main" className="dash pg set-pg">
      <section className="dash-panel pg-8" aria-labelledby="set-top">
        <div className="dash-ph">
          <div><h1 id="set-top">Settings</h1><p>Your own details. Every change is written to the activity log.</p></div>
        </div>
        <div className="set-id">
          <Avatar name={me.fullName} />
          <span><b>{me.fullName}</b><small>{me.email}</small></span>
          <span className={`pg-tag usr-role ${me.role}`}>{ROLE_LABEL[me.role]}</span>
          <span className="pg-tag">{me.orgName}</span>
        </div>
        <nav className="inv-views" aria-label="Views of this page">
          <Link href="/settings" scroll={false} className="dash-pill sm" aria-current={!look ? "page" : undefined}>Profile<b>Your name and role</b></Link>
          <Link href="/settings?tab=appearance" scroll={false} className="dash-pill sm" aria-current={look ? "page" : undefined}>Appearance<b>Coming soon</b></Link>
        </nav>
        {look ? (
          <section className="set-tile" aria-labelledby="look-h">
            <h2 id="look-h">Appearance</h2>
            <p className="pg-quiet">Light and dark mode are coming soon. Your choice will be kept for your account only.</p>
          </section>
        ) : <SettingsView name={me.fullName} email={me.email} role={ROLE_LABEL[me.role]} />}
      </section>
      <div className="pg-4 pg-col">
        <section className="dash-panel" aria-labelledby="job-h">
          <div className="dash-ph"><div><h2 id="job-h">Your role</h2><p>{ROLE_LABEL[me.role]}, set by a Manager</p></div></div>
          <p className="set-job">{ROLE_JOB[me.role]}</p>
        </section>
        <section className="dash-panel" aria-labelledby="pg-h">
          <div className="dash-ph"><div><h2 id="pg-h">Pages you can open</h2><p>The menu for your role</p></div></div>
          <ul className="set-pages">
            {menuFor(me.role).map((m) => <li key={m.href}><Link href={m.href}><Icon name={PAGE_ICON[m.href] ?? "home"} />{m.label}</Link></li>)}
          </ul>
        </section>
      </div>
    </main>
  );
}
