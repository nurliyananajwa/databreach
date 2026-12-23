import Link from "next/link";
import Avatar from "@/components/app/Avatar";
import { requirePage, titleFor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import Icon from "@/components/app/hub/icons";
import "./audit.css";
import { ROLE_LABEL, type Role } from "@/lib/roles";
import { AREAS, PERIODS, aboutIds, auditQuery, auditText, readAuditFilters, tablesOf, type AuditRow } from "@/lib/audit";

export const generateMetadata = titleFor("/audit", "Audit log");

const PAGE = 50;
const kl = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });
const klTime = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });
const ACCESS = ["profiles", "invitations"];

// Manager only. Every change in the system, newest first. The database writes
// these entries itself and refuses any edit or delete of them.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const db = await createClient();
  const [, sp] = await Promise.all([requirePage("/audit"), searchParams]);
  const f = readAuditFilters(sp);
  const since = f.period === "all" ? null : new Date(Date.now() - Number(f.period) * 864e5).toISOString();
  const day = new Date(Date.now() - 864e5).toISOString();
  const month = new Date(Date.now() - 30 * 864e5).toISOString();

  let q = db.from("audit_log").select("id, actor_id, table_name, record_id, action, details, created_at")
    .in("table_name", tablesOf(f.area)).order("id", { ascending: false }).limit(PAGE + 1);
  if (f.who) q = q.eq("actor_id", f.who);
  if (since) q = q.gte("created_at", since);
  if (f.before) q = q.lt("id", f.before);

  const [rowsQ, peopleQ, incidentsQ, setsQ, reportsQ, todayQ, monthQ, accessQ, noticesQ, tasksQ, sentQ] = await Promise.all([
    q,
    db.from("profiles").select("id, full_name, role, is_active").order("full_name"),
    db.from("incidents").select("id, code"),
    db.from("data_sets").select("id, code"),
    db.from("reports").select("id, ref_no"),
    db.from("audit_log").select("id", { count: "exact", head: true }).neq("table_name", "deadlines").gte("created_at", day),
    // The API returns at most 1,000 rows at a time, so the total is counted in the database
    // and the people are read from the newest 5,000 changes, 1,000 per request.
    Promise.all([0, 1, 2, 3, 4].map((k) => db.from("audit_log").select("actor_id", k ? {} : { count: "exact" })
      .neq("table_name", "deadlines").gte("created_at", month).order("id", { ascending: false }).range(k * 1000, k * 1000 + 999))),
    db.from("audit_log").select("id, actor_id, table_name, record_id, action, details, created_at").in("table_name", ACCESS)
      .neq("action", "insert").order("id", { ascending: false }).limit(3),
    // An update of a notice or task stores only what changed, so look up its incident.
    db.from("notifications").select("id, incident_id"),
    db.rpc("list_tasks"),
    db.from("notifications").select("id, incident_id, recipient, sent_at, sent_without_approval").gte("sent_at", month).order("sent_at", { ascending: false }),
  ]);
  const parent = new Map<string, string>([
    ...((noticesQ.data ?? []) as { id: string; incident_id: string }[]).map((x) => [x.id, x.incident_id] as [string, string]),
    ...((tasksQ.data ?? []) as { id: string; incident_id: string }[]).map((x) => [x.id, x.incident_id] as [string, string]),
  ]);

  const all = (rowsQ.data ?? []) as AuditRow[];
  const rows = all.slice(0, PAGE);
  const older = all.length > PAGE ? rows[rows.length - 1].id : null;
  const people = (peopleQ.data ?? []) as { id: string; full_name: string; role: Role; is_active: boolean }[];
  const name = (id: string | null) => (id ? people.find((p) => p.id === id)?.full_name ?? "A former user" : "System");
  const code = new Map<string, string>([
    ...((incidentsQ.data ?? []) as { id: string; code: string }[]).map((x) => [x.id, x.code] as [string, string]),
    ...((setsQ.data ?? []) as { id: string; code: string }[]).map((x) => [x.id, x.code] as [string, string]),
    ...((reportsQ.data ?? []) as { id: string; ref_no: string }[]).map((x) => [x.id, x.ref_no] as [string, string]),
  ]);
  const skipped = ((sentQ.data ?? []) as { id: string; incident_id: string; sent_at: string; sent_without_approval: string | null }[])
    .filter((n) => n.sent_without_approval);
  const monthActors = new Set(monthQ.flatMap((r) => (r.data ?? []) as { actor_id: string | null }[]).map((r) => r.actor_id).filter(Boolean));
  const monthCount = monthQ[0].count ?? 0;
  const access = (accessQ.data ?? []) as AuditRow[];
  const filtered = Boolean(f.who || f.area || f.period !== "30");

  const about = (r: AuditRow) => {
    const a = aboutIds(r);
    if (!a.incident && parent.has(r.record_id)) a.incident = parent.get(r.record_id);
    if (a.incident && code.has(a.incident)) return <Link href={`/incidents/${a.incident}?tab=history`}>{code.get(a.incident)}</Link>;
    if (a.dataSet && code.has(a.dataSet)) return <Link href={`/inventory/${a.dataSet}`}>{code.get(a.dataSet)}</Link>;
    if (a.report && code.has(a.report)) return <Link href={`/reports/${a.report}`}>{code.get(a.report)}</Link>;
    if (a.person) return name(a.person);
    return <span className="inv-muted">—</span>;
  };

  // One line per action: the same person doing the same thing to the same
  // record within a minute (six rules in one assessment) is shown once.
  const key = (r: AuditRow) => `${r.actor_id}|${r.table_name}|${r.action}|${aboutIds(r).incident ?? parent.get(r.record_id) ?? r.record_id}`;
  const lines: (AuditRow & { times: number })[] = [];
  // A change with nothing to read ("Changed an incident", an internal flag) is
  // dropped when the same person made a readable change to the same record
  // within a minute; the readable line already tells the story.
  const same = (a: AuditRow, b: AuditRow) => a.actor_id === b.actor_id && Math.abs(Date.parse(a.created_at) - Date.parse(b.created_at)) < 60_000
    && (aboutIds(a).incident ?? parent.get(a.record_id) ?? a.record_id) === (aboutIds(b).incident ?? parent.get(b.record_id) ?? b.record_id);
  const blank = (r: AuditRow) => r.action === "update" && !auditText(r).extra && r.table_name !== "deadlines";
  const shown = rows.filter((r) => !(blank(r) && rows.some((o) => o !== r && !blank(o) && same(o, r))));
  for (const r of shown) {
    const prev = lines[lines.length - 1];
    if (prev && r.action === "insert" && key(prev) === key(r) && Math.abs(Date.parse(prev.created_at) - Date.parse(r.created_at)) < 60_000) prev.times++;
    else lines.push({ ...r, times: 1 });
  }
  const plural = (what: string, n: number) => n === 1 ? what : what.replace(/^(\w+) (an?) (.+)$/, (_m, v, _a, thing) => `${v} ${n} ${thing}s`);

  // changes per person in the last 30 days, for the side panel
  const perPerson = [...monthQ.flatMap((r) => (r.data ?? []) as { actor_id: string | null }[])
    .reduce((m, r) => (r.actor_id ? m.set(r.actor_id, (m.get(r.actor_id) ?? 0) + 1) : m), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1]);
  const most = Math.max(1, ...perPerson.map(([, n]) => n));
  const activeCount = people.filter((p) => p.is_active).length;

  // Rows come newest first; a day heading starts each new day.
  let lastDay = "";

  return (
    <main id="main" className="dash pg aud-pg">
      <section className="dash-panel pg-8" aria-labelledby="aud-top">
        <div className="dash-ph">
          <div><h1 id="aud-top">Audit log</h1><p>Every change in the system, newest first. Entries are locked: nobody can edit or delete them, not even a Manager.</p></div>
        </div>
        <dl className="hub-stats il-stats">
          <div><dt>Last 24 hours</dt><dd>{todayQ.count ?? 0}</dd><small>changes by people</small></div>
          <div><dt>Last 30 days</dt><dd>{monthCount}</dd><small>changes</small></div>
          <div><dt>People who changed things</dt><dd>{monthActors.size}</dd><small>of {activeCount} active</small></div>
          <div className={skipped.length ? "late" : "done"}><dt>Sent without approval</dt><dd>{skipped.length}</dd><small>{skipped.length ? "Commissioner notices, 30 days" : "every notice approved"}</small></div>
        </dl>
        {skipped.length > 0 && <p className="aud-skip">Latest: “{skipped[0].sent_without_approval}” · {code.get(skipped[0].incident_id) ?? "incident"}, {kl.format(new Date(skipped[0].sent_at))}</p>}

        <div className="inv-listh"><div><h2 id="aud-h">{f.area ? AREAS[f.area].label : "Every change"}</h2><p>Newest first · times in Malaysian time</p></div></div>
        <form className="reg-filters aud-filters" method="get" role="search" aria-label="Filter the audit log">
          <div className="inv-field"><label htmlFor="who">Person</label>
            <select id="who" name="who" defaultValue={f.who}><option value="">Anyone</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.full_name} ({ROLE_LABEL[p.role]}{p.is_active ? "" : ", access off"})</option>)}</select></div>
          <div className="inv-field"><label htmlFor="area">Area</label>
            <select id="area" name="area" defaultValue={f.area}><option value="">Everything people did</option>
              {Object.entries(AREAS).map(([k, a]) => <option key={k} value={k}>{a.label}</option>)}</select></div>
          <div className="inv-field"><label htmlFor="period">Period</label>
            <select id="period" name="period" defaultValue={f.period}>{Object.entries(PERIODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <button type="submit" className="hub-btn soft">Show</button>
          {filtered && <Link href="/audit" className="inc-link">Clear</Link>}
        </form>

        {rowsQ.error ? <p role="alert" className="pg-quiet">The audit log could not be loaded. Please refresh the page.</p>
          : rows.length === 0 ? <div className="sh-empty"><Icon name="list" /><b>Nothing here</b><p>{filtered ? "Nothing matches. Try another person, area or period." : "Changes show here as people use the system."}</p></div>
          : (
            <table className="aud-table">
              <thead><tr><th scope="col">Time</th><th scope="col">Who</th><th scope="col">What happened</th><th scope="col">About</th></tr></thead>
              <tbody>
                {lines.flatMap((r) => {
                  const d = kl.format(new Date(r.created_at));
                  const t = auditText(r);
                  const out = [];
                  if (d !== lastDay) { lastDay = d; out.push(<tr key={`d${r.id}`} className="aud-day"><th colSpan={4} scope="colgroup">{d}</th></tr>); }
                  out.push(
                    <tr key={r.id}>
                      <td className="aud-time">{klTime.format(new Date(r.created_at))}</td>
                      <td><span className="usr-who sm"><Avatar name={r.table_name === "deadlines" || !r.actor_id ? undefined : name(r.actor_id)} />{r.table_name === "deadlines" ? "System" : name(r.actor_id)}</span></td>
                      <td><b>{plural(t.what, r.times)}</b>{t.extra && <small>{t.extra}</small>}</td>
                      <td>{about(r)}</td>
                    </tr>,
                  );
                  return out;
                })}
              </tbody>
            </table>
          )}
        {(older || f.before) && (
          <div className="aud-more">
            {f.before && <Link href={`/audit${auditQuery({ ...f, before: null })}`} className="inc-link">Back to the newest</Link>}
            {older && <Link href={`/audit${auditQuery({ ...f, before: older })}`} className="hub-btn soft">Older entries</Link>}
          </div>
        )}
      </section>

      <div className="pg-4 pg-col">
        <section className="dash-panel" aria-labelledby="who-h">
          <div className="dash-ph"><div><h2 id="who-h">Who made changes</h2><p>Last 30 days, most first</p></div></div>
          {perPerson.length ? (
            <ul className="pg-feed tsk-who">
              {perPerson.slice(0, 6).map(([id, n]) => (
                <li key={id}><Avatar name={name(id)} /><span><b>{name(id)}</b><small>{n} change{n === 1 ? "" : "s"}</small></span><i aria-hidden="true"><b style={{ width: `${(n / most) * 100}%` }} /></i></li>
              ))}
            </ul>
          ) : <p className="pg-quiet">Nobody has changed anything in the last 30 days.</p>}
        </section>
        <section className="dash-panel" aria-labelledby="acc-h">
          <div className="dash-ph"><div><h2 id="acc-h">Access changes</h2><p>Roles, access and invitations</p></div></div>
          {access.length ? (
            <ul className="aud-acc">
              {access.map((r) => {
                const t = auditText(r);
                const head = r.table_name === "profiles" ? `${name(r.record_id)}: ${t.extra || "details changed"}` : `Invitation ${t.extra || "changed"}`;
                return <li key={r.id}><b>{head.charAt(0).toUpperCase() + head.slice(1)}</b><span className="usr-who sm"><Avatar name={r.actor_id ? name(r.actor_id) : undefined} />by {name(r.actor_id)} · {kl.format(new Date(r.created_at))}</span></li>;
              })}
            </ul>
          ) : <p className="pg-quiet">No changes yet. Role changes, access turned off and cancelled invitations show here.</p>}
          <Link href={`/audit${auditQuery({ area: "people", period: "all" })}`} className="dash-pill sm aud-all">All access changes</Link>
        </section>
      </div>
    </main>
  );
}
