import Link from "next/link";
import { requirePage, titleFor } from "@/lib/auth";
import Avatar from "@/components/app/Avatar";
import { createClient } from "@/lib/supabase/server";
import { ROLE_JOB, ROLE_LABEL, type Role } from "@/lib/roles";
import Icon from "@/components/app/hub/icons";
import { ActiveForm, InviteForm, RevokeForm, RoleForm } from "./forms";
import "./users.css";

export const generateMetadata = titleFor("/users", "Users");

const kl = new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeZone: "Asia/Kuala_Lumpur" });

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const db = await createClient();
  const [me, sp, { data: users, error: usersError }, { data: invites }] = await Promise.all([
    requirePage("/users"),
    searchParams,
    db.from("profiles").select("id, full_name, email, role, is_active, created_at").order("full_name"),
    db
      .from("invitations")
      .select("id, email, role, created_at")
      .is("accepted_at", null)
      .is("revoked_at", null)
      .order("created_at", { ascending: false }),
  ]);

  const inv = sp.view === "invites";
  const people = users ?? [];
  const active = people.filter((u) => u.is_active);
  const count = (r: Role) => active.filter((u) => u.role === r).length;
  const waiting = invites ?? [];

  return (
    <main id="main" className="dash pg usr-pg">
      <section className="dash-panel pg-8" aria-labelledby="usr-top">
        <div className="dash-ph">
          <div><h1 id="usr-top">Users</h1><p>Invite people with their Google account and give each one a role. Only invited accounts can see anything.</p></div>
          {!inv && <Link href="/users?view=invites#invite-heading" className="dash-cta"><Icon name="plus" />Invite someone</Link>}
        </div>
        <dl className="hub-stats il-stats">
          <div><dt>Active</dt><dd>{active.length}</dd><small>{people.length - active.length ? `${people.length - active.length} turned off` : "everyone"}</small></div>
          <div className={count("dp_lead") ? "run" : "warn"}><dt>Compliance Officer</dt><dd>{count("dp_lead")}</dd><small>{count("dp_lead") ? "runs breaches" : "needs one"}</small></div>
          <div className={count("manager") ? "sens" : undefined}><dt>Managers</dt><dd>{count("manager")}</dd><small>approve notices</small></div>
          <div><dt>Staff</dt><dd>{count("staff")}</dd><small>report breaches</small></div>
        </dl>
        <nav className="inv-views" aria-label="Views of this page">
          <Link href="/users" scroll={false} className="dash-pill sm" aria-current={!inv ? "page" : undefined}>People<b>{active.length} active</b></Link>
          <Link href="/users?view=invites" scroll={false} className="dash-pill sm" aria-current={inv ? "page" : undefined}>Invitations<b>{waiting.length} waiting to sign in</b></Link>
        </nav>

        {inv ? <>
          <section className="usr-invite" aria-labelledby="invite-heading">
            <h2 id="invite-heading">Invite someone</h2>
            <p>They get access the first time they sign in with this Google account.</p>
            <InviteForm />
          </section>
          <div className="inv-listh"><div><h2 id="pending-heading">Waiting to sign in<span>{waiting.length}</span></h2><p>Invited, not signed in yet</p></div></div>
          {waiting.length ? (
            <ul className="usr-list">
              {waiting.map((i) => (
                <li key={i.id}>
                  <span className="usr-who"><Avatar /><span><b>{i.email}</b><small>Invited {kl.format(new Date(i.created_at))}</small></span></span>
                  <span className={`pg-tag usr-role ${i.role}`}>{ROLE_LABEL[i.role as Role]}</span>
                  <span className="usr-acts"><RevokeForm invitationId={i.id} /></span>
                </li>
              ))}
            </ul>
          ) : <p className="pg-quiet">Nobody is waiting. Invite someone above.</p>}
        </> : <>
          <div className="inv-listh"><div><h2 id="people-heading">People<span>{people.length}</span></h2><p>Change a role or turn someone&apos;s access off. Nobody is ever deleted.</p></div></div>
          {usersError && <p role="alert" className="pg-quiet">Could not load users: {usersError.message}</p>}
          <ul className="usr-list">
            {people.map((u) => {
              const isMe = u.id === me.id;
              return (
                <li key={u.id} className={u.is_active ? undefined : "is-off"}>
                  <span className="usr-who"><Avatar name={u.full_name} /><span><b>{u.full_name}{isMe && <em> (you)</em>}</b><small>{u.email}</small></span></span>
                  <span className="usr-state">
                    <span className={`pg-tag usr-role ${u.role}`}>{ROLE_LABEL[u.role as Role]}</span>
                    <span className={`pg-tag${u.is_active ? " done" : ""}`}>{u.is_active ? "Active" : "Deactivated"}</span>
                    <small>Since {kl.format(new Date(u.created_at))}</small>
                  </span>
                  <span className="usr-acts">
                    {isMe ? <small>You cannot change your own role or access.</small> : <>
                      <RoleForm userId={u.id} role={u.role as Role} />
                      <ActiveForm userId={u.id} active={u.is_active} />
                    </>}
                  </span>
                </li>
              );
            })}
          </ul>
        </>}
      </section>

      <div className="pg-4 pg-col">
        <section className="dash-panel" aria-labelledby="rl-h">
          <div className="dash-ph"><div><h2 id="rl-h">What each role does</h2><p>Who has it now</p></div></div>
          <ul className="usr-roles">
            {(["dp_lead", "manager", "staff"] as Role[]).map((r) => {
              const who = active.filter((u) => u.role === r);
              return (
                <li key={r}>
                  <span className={`pg-tag usr-role ${r}`}>{ROLE_LABEL[r]}</span>
                  <p>{ROLE_JOB[r]}</p>
                  <span className="dash-stack">{who.slice(0, 5).map((u) => <Avatar key={u.id} name={u.full_name} />)}{!who.length && <small>Nobody yet</small>}</span>
                </li>
              );
            })}
          </ul>
        </section>
        {!inv && waiting.length > 0 && (
          <section className="dash-panel" aria-labelledby="wt-h">
            <div className="dash-ph"><div><h2 id="wt-h">Waiting to sign in</h2><p>{waiting.length} invitation{waiting.length === 1 ? "" : "s"}</p></div></div>
            <ul className="pg-feed">
              {waiting.slice(0, 5).map((i) => <li key={i.id}><Avatar /><span><b>{i.email}</b><small>{ROLE_LABEL[i.role as Role]} · invited {kl.format(new Date(i.created_at))}</small></span></li>)}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
