import { requirePage, titleFor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import Avatar from "@/components/app/Avatar";
import Pending from "@/components/app/hub/Pending";
import type { Tab } from "@/components/app/PageTabs";
import Icon from "@/components/app/hub/icons";
import { ROLE_LABEL, type Role } from "@/lib/roles";
import { TaskList, type Task } from "../incidents/TaskList";

export const generateMetadata = titleFor("/tasks", "Tasks");

const VIEWS = ["open", "overdue", "done"] as const;
type View = (typeof VIEWS)[number];

export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const db = await createClient();
  const [me, sp, tasksQ, peopleQ] = await Promise.all([
    requirePage("/tasks"), searchParams,
    db.rpc("list_tasks"),   // Staff get only their own tasks (checked in the database)
    db.from("profiles").select("id, full_name, role, is_active").eq("is_active", true).order("full_name"),
  ]);
  const view: View = VIEWS.includes(sp.view as View) ? (sp.view as View) : "open";
  const lead = me.role === "dp_lead";
  const all = (tasksQ.data ?? []) as Task[];
  const now = Date.now();
  const open = all.filter((t) => !t.completed_at);
  const overdue = open.filter((t) => t.due_at && new Date(t.due_at).getTime() < now);
  const done = all.filter((t) => t.completed_at).sort((a, b) => b.completed_at!.localeCompare(a.completed_at!));
  const shown = view === "overdue" ? overdue : view === "done" ? done : open;
  const people = (peopleQ.data ?? []).map((p) => ({ id: p.id as string, name: p.full_name as string, role: ROLE_LABEL[p.role as Role] }));
  const mineOpen = open.filter((t) => t.assignee_id === me.id).length;

  const tabs: Tab[] = [
    { href: "/tasks", icon: "list", title: "Open", sub: lead || me.role === "manager" ? `${open.length} open · ${mineOpen} yours` : `${open.length} to do`, current: view === "open" },
    { href: "/tasks?view=overdue", icon: "clock", title: "Overdue", sub: overdue.length ? `${overdue.length} past the due date` : "None", current: view === "overdue", warn: overdue.length > 0 },
    { href: "/tasks?view=done", icon: "check", title: "Done", sub: `${done.length} finished`, current: view === "done" },
  ];
  const intro = me.role === "staff"
    ? "Tasks the Compliance Officer gave you. Tick each one when it is done."
    : "Follow-up work for every breach. The Compliance Officer adds tasks on each incident's Tasks tab.";

  // Who holds the open tasks, most first (nobody yet counts as its own row).
  const holders = [...open.reduce((m, t) => { const k = t.assignee_id ? t.assignee_name ?? "A former user" : ""; return m.set(k, (m.get(k) ?? 0) + 1); }, new Map<string, number>())]
    .sort((a, b) => b[1] - a[1]);
  const byIncident = [...open.reduce((m, t) => m.set(t.incident_code, (m.get(t.incident_code) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const title = view === "done" ? "Done" : view === "overdue" ? "Overdue tasks" : me.role === "staff" ? "Your tasks" : "Open tasks";

  return (
    <main id="main" className="dash pg tsk-pg">
      <section className="dash-panel pg-8" aria-labelledby="tsk-top">
        <div className="dash-ph">
          <div><h1 id="tsk-top">Tasks</h1><p>{intro}</p></div>
          {me.role === "staff" && <Link href="/report" className="dash-cta"><Icon name="plus" />Report a breach<Pending /></Link>}
        </div>
        {!tasksQ.error && (
          <dl className="hub-stats il-stats">
            <div><dt>Open</dt><dd>{open.length}</dd><small>{lead || me.role === "manager" ? `${mineOpen} yours` : "to do"}</small></div>
            <div className={overdue.length ? "late" : undefined}><dt>Overdue</dt><dd>{overdue.length}</dd><small>past the due date</small></div>
            <div><dt>No due date</dt><dd>{open.filter((t) => !t.due_at).length}</dd><small>open, undated</small></div>
            <div className={done.length ? "done" : undefined}><dt>Done</dt><dd>{done.length}</dd><small>finished</small></div>
          </dl>
        )}
        <nav className="inv-views" aria-label="Views of this page">
          {tabs.map((t) => <Link key={t.href} href={t.href} scroll={false} className={`dash-pill sm${t.warn ? " warn" : ""}`} aria-current={t.current ? "page" : undefined}>{t.title}<b>{t.sub}</b></Link>)}
        </nav>
        <div className="inv-listh"><div><h2 id="t-h">{title} <span>{shown.length}</span></h2><p>{view === "done" ? "Newest first" : "Due first; tasks with no due date last"}</p></div></div>
        {tasksQ.error ? <p role="alert" className="pg-quiet">The tasks could not be loaded. Please refresh the page.</p>
          : shown.length === 0 ? (
            <div className="sh-empty"><span className="dash-orb" aria-hidden="true"><Icon name="check" /></span>
              <b>{view === "done" ? "Nothing finished yet" : view === "overdue" ? "Nothing overdue" : "Nothing to do"}</b>
              <p>{view === "open" && me.role === "staff" ? "When the Compliance Officer gives you a task, it appears here and in your bell." : "Tasks appear here as they are added on each incident."}</p></div>
          ) : (
            <TaskList tasks={shown} people={people} meId={me.id} canManage={lead} now={now} showIncident={me.role === "staff" ? "code" : "link"} empty="" />
          )}
      </section>
      <div className="pg-4 pg-col">
        {me.role === "staff" ? (
          <section className="dash-panel" aria-labelledby="due-h">
            <div className="dash-ph"><div><h2 id="due-h">Due next</h2><p>Your open tasks by due date</p></div></div>
            {open.length ? (
              <ul className="apv-left tsk-due">
                {open.map((t) => {
                  const left = t.due_at ? new Date(t.due_at).getTime() - now : null;
                  const tone = left === null ? "" : left < 0 ? "late" : left < 864e5 ? "warn" : "run";
                  const text = left === null ? "No due date" : left < 0 ? "Overdue" : left < 864e5 ? `${Math.max(1, Math.floor(left / 36e5))} h left` : `${Math.floor(left / 864e5)} days left`;
                  return <li key={t.id}><span><b>{t.incident_code}</b><small>{t.title}</small></span><span className={`pg-tag ${tone}`}>{text}</span></li>;
                })}
              </ul>
            ) : <p className="pg-quiet">Nothing to do.</p>}
          </section>
        ) : (
          <section className="dash-panel" aria-labelledby="who-h">
          <div className="dash-ph"><div><h2 id="who-h">Who has them</h2><p>Open tasks by person</p></div></div>
          {holders.length ? (
            <ul className="pg-feed tsk-who">
              {holders.map(([name, k]) => (
                <li key={name || "nobody"}><Avatar name={name || undefined} /><span><b>{name || "Nobody yet"}</b><small>{k} open {k === 1 ? "task" : "tasks"}</small></span>
                  <i aria-hidden="true"><b style={{ width: `${(k / Math.max(1, open.length)) * 100}%` }} /></i></li>
              ))}
            </ul>
          ) : <p className="pg-quiet">No open tasks.</p>}
        </section>
        )}
        <section className="dash-panel" aria-labelledby="byi-h">
          <div className="dash-ph"><div><h2 id="byi-h">By incident</h2><p>Where the open work is</p></div></div>
          {byIncident.length ? (
            <dl className="pg-bars">
              {byIncident.map(([code, k]) => <div key={code}><dt>{code}</dt><dd>{k}</dd><i aria-hidden="true"><b style={{ width: `${(k / Math.max(1, open.length)) * 100}%` }} /></i></div>)}
            </dl>
          ) : <p className="pg-quiet">Nothing open.</p>}
        </section>
      </div>
    </main>
  );
}
