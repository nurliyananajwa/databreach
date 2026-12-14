import { requirePage, titleFor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/app/PageHeader";
import type { Tab } from "@/components/app/PageTabs";
import Icon from "@/components/app/hub/icons";
import { Empty } from "@/components/app/hub/ui";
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

  return (
    <>
      <PageHeader tabs={tabs} title="Tasks" intro={intro} action={me.role === "staff" ? { href: "/report", label: "Report a breach with AI help" } : undefined} />
      <main id="main" className="hub-main">
        <section className="hub-card hub-view" aria-labelledby="t-h">
          <div className="hub-ch"><div>
            <h2 id="t-h"><Icon name={view === "done" ? "check" : view === "overdue" ? "clock" : "list"} />{view === "done" ? "Done" : view === "overdue" ? "Overdue tasks" : me.role === "staff" ? "Your tasks" : "Open tasks"}</h2>
            <p className="sub">{view === "done" ? "Newest first" : "Due first; tasks with no due date last"}</p>
          </div></div>
          {tasksQ.error ? <p role="alert" className="hub-msg-err">The tasks could not be loaded. Please refresh the page.</p>
            : shown.length === 0 ? (
              <Empty icon="check" title={view === "done" ? "Nothing finished yet" : view === "overdue" ? "Nothing overdue" : "Nothing to do"}
                body={view === "open" && me.role === "staff" ? "When the Compliance Officer gives you a task, it appears here and in your bell." : "Tasks appear here as they are added on each incident."} />
            ) : (
              <TaskList tasks={shown} people={people} meId={me.id} canManage={lead} now={now} showIncident={me.role === "staff" ? "code" : "link"} empty="" />
            )}
        </section>
      </main>
    </>
  );
}
