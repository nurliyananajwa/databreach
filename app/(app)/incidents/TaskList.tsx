"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Icon from "@/components/app/hub/icons";
import Avatar from "@/components/app/Avatar";
import { Message, useAction } from "@/components/app/FormAction";
import { klDateTime, timeLeft } from "@/lib/incidents";
import { toKlInput } from "@/lib/notices";
import { addTask, closeIncident, completeTask, updateTask } from "./task-actions";

export type Task = {
  id: string; incident_id: string; incident_code: string; title: string; assignee_id: string | null; assignee_name: string | null;
  due_at: string | null; completed_at: string | null; created_by: string | null; created_at: string;
  done_note?: string | null;
};
export type Person = { id: string; name: string; role: string };

const kl = (iso: string) => klDateTime.format(new Date(iso));

function Due({ t, now }: { t: Task; now: number }) {
  if (t.completed_at) return <span className="inc-chip good">Done {kl(t.completed_at)}</span>;
  if (!t.due_at) return <span className="inc-chip">No due date</span>;
  const left = timeLeft(t.due_at, now);
  return <span className={`inc-chip${left.overdue ? " hot" : ""}`}>{left.overdue ? `Overdue: was due ${kl(t.due_at)}` : `Due ${kl(t.due_at)} · ${left.text}`}</span>;
}

function TaskFields({ people, t }: { people: Person[]; t?: Task }) {
  const [due, setDue] = useState(t?.due_at ? toKlInput(new Date(t.due_at)) : "");
  return (
    <>
      <div className="inv-field tsk-what">
        <label htmlFor={`${t?.id ?? "new"}-title`}>What needs doing</label>
        <input id={`${t?.id ?? "new"}-title`} name="title" defaultValue={t?.title} required minLength={3} maxLength={160}
          placeholder={t ? undefined : "e.g. Ask the client to confirm the file is deleted"} />
      </div>
      <div className="inv-field">
        <label htmlFor={`${t?.id ?? "new"}-who`}>Who</label>
        <select id={`${t?.id ?? "new"}-who`} name="assignee" defaultValue={t?.assignee_id ?? ""}>
          <option value="">Nobody yet</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.role})</option>)}
        </select>
      </div>
      <div className="inv-field">
        <label htmlFor={`${t?.id ?? "new"}-due`}>Due <span>(optional)</span></label>
        <input id={`${t?.id ?? "new"}-due`} type="datetime-local" name="due" value={due} onChange={(e) => setDue(e.target.value)} />
      </div>
    </>
  );
}

export function AddTask({ incidentId, people }: { incidentId: string; people: Person[] }) {
  const { state, pending, onSubmit } = useAction(addTask);
  // A new, empty form after each task is added.
  const [round, setRound] = useState(0);
  const [seen, setSeen] = useState(state);
  if (state !== seen) { setSeen(state); if (state.ok) setRound((r) => r + 1); }
  return (
    <form key={round} onSubmit={onSubmit} className="tsk-add">
      <input type="hidden" name="incident" value={incidentId} />
      <TaskFields people={people} />
      <button type="submit" className="hub-btn" disabled={pending}>{pending ? "Adding…" : "Add task"}</button>
      <div className="tsk-msg"><Message state={state} /></div>
    </form>
  );
}

function Done({ t }: { t: Task }) {
  const { state, pending, onSubmit } = useAction(completeTask);
  const [open, setOpen] = useState(false);
  return (
    <form onSubmit={onSubmit} className="tsk-done">
      <input type="hidden" name="task" value={t.id} />
      <input type="hidden" name="incident" value={t.incident_id} />
      <button type="button" className={`tsk-box${open ? " half" : ""}`} aria-expanded={open} onClick={() => setOpen(!open)} aria-label={`Mark done: ${t.title}`}>{open && <Icon name="check" />}</button>
      {open && (
        <div className="tsk-note">
          <label htmlFor={`note-${t.id}`}>Note for the Compliance Officer <span>(optional)</span></label>
          <textarea id={`note-${t.id}`} name="note" rows={2} maxLength={300} placeholder="e.g. Shredded at 3 pm, nothing left on the printer" />
          <div className="inc-row">
            <button key="done" type="submit" className="hub-btn" disabled={pending}>{pending ? "Saving…" : "Mark done"}</button>
            <button key="cancel" type="button" className="inc-link" onClick={() => setOpen(false)}>Cancel</button>
          </div>
          {state.error && <Message state={state} />}
        </div>
      )}
    </form>
  );
}

function Edit({ t, people, onClose }: { t: Task; people: Person[]; onClose: () => void }) {
  const { state, pending, onSubmit } = useAction(updateTask);
  useEffect(() => { if (state.ok) onClose(); }, [state, onClose]);
  return (
    <form onSubmit={onSubmit} className="tsk-add tsk-edit">
      <input type="hidden" name="task" value={t.id} />
      <input type="hidden" name="incident" value={t.incident_id} />
      <TaskFields people={people} t={t} />
      <div className="inc-row">
        <button type="submit" className="hub-btn" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
        <button type="button" className="inc-link" onClick={onClose}>Cancel</button>
      </div>
      <div className="tsk-msg"><Message state={state.ok ? {} : state} /></div>
    </form>
  );
}

/** One list of tasks. canManage: the Compliance Officer may edit and finish any
 *  open task; everyone else may finish only the tasks given to them. */
export function TaskList({ tasks, people, meId, canManage, showIncident, empty, now }: {
  tasks: Task[]; people: Person[]; meId: string; canManage: boolean;
  now: number;                      // the server's clock, so server and browser draw the same text
  showIncident?: "link" | "code";   // Staff see the incident code but cannot open the incident
  empty: string;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  if (tasks.length === 0) return <p className="inv-sub">{empty}</p>;
  return (
    <ul className="tsk-list">
      {tasks.map((t) => (
        <li key={t.id} className={t.completed_at ? "is-done" : t.due_at && new Date(t.due_at).getTime() < now ? "is-late" : undefined}>
          {editing === t.id ? <Edit t={t} people={people} onClose={() => setEditing(null)} /> : (
            <>
              {t.completed_at
                ? <span className="tsk-box on" aria-hidden="true"><Icon name="check" /></span>
                : canManage || t.assignee_id === meId ? <Done key={t.id} t={t} /> : <span className="tsk-box" aria-hidden="true" />}
              <Avatar name={t.assignee_id ? (t.assignee_name ?? undefined) : undefined} />
              <span className="tsk-text">
                <b>{t.title}</b>
                <small>
                  {showIncident === "link" && <><Link href={`/incidents/${t.incident_id}?tab=tasks`}>{t.incident_code}</Link> · </>}
                  {showIncident === "code" && <>{t.incident_code} · </>}
                  {t.assignee_id ? (t.assignee_id === meId ? "You" : t.assignee_name ?? "A former user") : "Nobody yet"}
                </small>
                {t.done_note && <small className="tsk-said">Note: {t.done_note}</small>}
              </span>
              <Due t={t} now={now} />
              {canManage && !t.completed_at && <button type="button" className="inc-link" onClick={() => setEditing(t.id)}>Edit</button>}
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

export function CloseCard({ incidentId, checks, closed, canClose }: {
  incidentId: string; checks: { ok: boolean; text: string }[]; closed: boolean; canClose: boolean;
}) {
  const { state, pending, onSubmit } = useAction(closeIncident);
  const [sure, setSure] = useState(false);
  const ready = checks.every((c) => c.ok);
  return (
    <section className="hub-card" aria-labelledby="close-h">
      <h2 id="close-h" className="inv-h"><Icon name="lock" />{closed ? "Closed" : "Close this incident"}</h2>
      {closed ? <p className="inv-sub">It stays in the breach register for 2 years and cannot be deleted before then.</p> : (
        <>
          <ul className="tsk-checks">
            {checks.map((c) => <li key={c.text} className={c.ok ? "ok" : "no"}><Icon name={c.ok ? "check" : "x"} />{c.text}</li>)}
          </ul>
          {canClose && (
            <form onSubmit={onSubmit}>
              <input type="hidden" name="incident" value={incidentId} />
              {sure ? (
                <div className="inc-row">
                  <button key="yes" type="submit" className="hub-btn" disabled={pending}>{pending ? "Closing…" : "Yes, close it"}</button>
                  <button type="button" className="inc-link" onClick={() => setSure(false)}>Keep it open</button>
                </div>
              ) : (
                <button key="ask" type="button" className="hub-btn" disabled={!ready} onClick={() => setSure(true)}>Close incident</button>
              )}
              <Message state={state} />
            </form>
          )}
          <p className="inv-note">A closed incident stays in the breach register for 2 years.</p>
        </>
      )}
    </section>
  );
}
