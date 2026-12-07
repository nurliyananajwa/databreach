-- Sprint 4: notices (draft, approval, recorded as sent), tasks, alerts and the
-- breach register. Most of the notice and task actions were written in Sprint 1
-- (migration 05); this migration fixes three gaps found when building the pages:
--   1. A notice could be drafted, submitted or approved from an out-of-date
--      decision. All decision checks now use one rule, private.current_decision,
--      the same rule as the deadlines (migration 15) and the app's isOutOfDate.
--   2. A draft copied the breach description out of its encrypted column into
--      plain JSON (and so into the audit log). Drafts are now stored encrypted,
--      and the audit log skips every *_enc column.
--   3. Nobody was told about a new task, a draft waiting for approval, or a
--      draft sent back. These now raise alerts, each with a kind so the app
--      knows where the alert leads.

-- ================================================================ one decision rule
-- The newest decision, or an empty row when it is out of date: the exposed data
-- changed after the last assessment, or a newer assessment run exists.
create function private.current_decision(p_incident uuid) returns public.decisions
language plpgsql stable security definer set search_path = '' as $$
declare d public.decisions;
begin
  d := private.latest_decision(p_incident);
  if d.id is not null and (
       (select needs_reassessment from public.incidents where id = p_incident)
       or d.assessment_run < (select coalesce(max(run_no), 0) from public.assessments where incident_id = p_incident)) then
    d := null;
  end if;
  return d;
end $$;

create or replace function private.refresh_deadlines(p_incident uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  i   public.incidents;
  d   public.decisions;
  c_sent timestamptz;   -- Commissioner notified
  s_sent timestamptz;   -- individuals notified
  u_sent timestamptz;   -- phased update sent
  v_due  timestamptz;
  v_met  timestamptz;
  v_status text;
  v_prov boolean;
begin
  select * into i from public.incidents where id = p_incident;
  if not found then return; end if;

  -- An out-of-date decision switches nothing off (migration 15).
  d := private.current_decision(p_incident);

  select min(sent_at) into c_sent from public.notifications
   where incident_id = p_incident and recipient = 'commissioner' and status = 'sent';
  select min(sent_at) into s_sent from public.notifications
   where incident_id = p_incident and recipient = 'data_subjects' and status = 'sent';
  select min(sent_at) into u_sent from public.notifications
   where incident_id = p_incident and recipient = 'commissioner_update' and status = 'sent';

  -- 1. Commissioner, 72 hours
  v_due := i.aware_at + interval '72 hours';
  v_met := null;
  if d.id is not null and not d.notify_commissioner then
    v_status := 'not_required';
  elsif c_sent is not null then
    v_met := c_sent;
    v_status := case when c_sent <= v_due then 'met' else 'missed' end;
  else
    v_status := 'open';
  end if;
  insert into public.deadlines as x (incident_id, type, due_at, provisional, met_at, status)
  values (p_incident, 'commissioner_72h', v_due, false, v_met, v_status)
  on conflict (incident_id, type) do update
    set due_at = excluded.due_at, provisional = excluded.provisional,
        met_at = excluded.met_at, status = excluded.status
    where (x.due_at, x.provisional, x.met_at, x.status) is distinct from
          (excluded.due_at, excluded.provisional, excluded.met_at, excluded.status);

  -- 2. Individuals, 7 days after the Commissioner notice
  v_prov := c_sent is null;
  v_due  := private.add_kl_days(coalesce(c_sent, i.aware_at + interval '72 hours'), 7);
  v_met  := null;
  if d.id is not null and not d.notify_subjects then
    v_status := 'not_required';
  elsif s_sent is not null then
    v_met := s_sent;
    v_status := case when s_sent <= v_due then 'met' else 'missed' end;
  else
    v_status := 'open';
  end if;
  insert into public.deadlines as x (incident_id, type, due_at, provisional, met_at, status)
  values (p_incident, 'subjects_7d', v_due, v_prov, v_met, v_status)
  on conflict (incident_id, type) do update
    set due_at = excluded.due_at, provisional = excluded.provisional,
        met_at = excluded.met_at, status = excluded.status
    where (x.due_at, x.provisional, x.met_at, x.status) is distinct from
          (excluded.due_at, excluded.provisional, excluded.met_at, excluded.status);

  -- 3. Phased follow-up, 30 days after the Commissioner notice
  v_due := private.add_kl_days(coalesce(c_sent, i.aware_at + interval '72 hours'), 30);
  v_met := null;
  if d.id is not null and not d.notify_commissioner then
    v_status := 'not_required';
  elsif coalesce(u_sent, i.followup_done_at) is not null then
    v_met := coalesce(u_sent, i.followup_done_at);
    v_status := case when v_met <= v_due then 'met' else 'missed' end;
  else
    v_status := 'open';
  end if;
  insert into public.deadlines as x (incident_id, type, due_at, provisional, met_at, status)
  values (p_incident, 'followup_30d', v_due, v_prov, v_met, v_status)
  on conflict (incident_id, type) do update
    set due_at = excluded.due_at, provisional = excluded.provisional,
        met_at = excluded.met_at, status = excluded.status
    where (x.due_at, x.provisional, x.met_at, x.status) is distinct from
          (excluded.due_at, excluded.provisional, excluded.met_at, excluded.status);
end $$;

-- ================================================================ audit log
create or replace function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_org uuid;
  v_details jsonb;
  k text;
begin
  -- find the organisation of this row
  v_org := case
    when tg_table_name = 'organisations' then (v_row ->> 'id')::uuid
    when v_row ? 'org_id'               then (v_row ->> 'org_id')::uuid
    when v_row ? 'incident_id' then (select org_id from public.incidents where id = (v_row ->> 'incident_id')::uuid)
    when v_row ? 'data_set_id' then (select org_id from public.data_sets where id = (v_row ->> 'data_set_id')::uuid)
  end;
  v_org := coalesce(v_org, nullif(current_setting('pdpa.deleting_org', true), '')::uuid);
  if v_org is null then
    return null;  -- reference data with no owner (e.g. criteria)
  end if;

  -- never copy encrypted text into the log (every column named *_enc)
  v_new := v_new - coalesce((select array_agg(k2) from jsonb_object_keys(v_new) k2 where k2 like '%\_enc'), '{}');
  v_old := v_old - coalesce((select array_agg(k2) from jsonb_object_keys(v_old) k2 where k2 like '%\_enc'), '{}');

  if tg_op = 'UPDATE' then
    v_details := jsonb_build_object('before', '{}'::jsonb, 'after', '{}'::jsonb);
    for k in select jsonb_object_keys(v_new) loop
      if v_new -> k is distinct from v_old -> k then
        v_details := jsonb_set(v_details, array['before', k], coalesce(v_old -> k, 'null'));
        v_details := jsonb_set(v_details, array['after', k],  coalesce(v_new -> k, 'null'));
      end if;
    end loop;
    if v_details -> 'after' = '{}'::jsonb then
      return null;  -- nothing visible changed
    end if;
  elsif tg_op = 'INSERT' then
    v_details := jsonb_build_object('after', v_new);
  else
    v_details := jsonb_build_object('before', v_old);
  end if;

  insert into public.audit_log (org_id, actor_id, table_name, record_id, action, details)
  values (v_org, auth.uid(), tg_table_name, (v_row ->> 'id')::uuid, lower(tg_op), v_details);
  return null;
end $$;

-- ================================================================ encrypted drafts
alter table public.notifications add column draft_enc bytea;
update public.notifications set draft_enc = private.encrypt(draft::text) where draft <> '{}'::jsonb;
alter table public.notifications drop column draft;

-- Is this kind of notice still needed by the current decision? Raises if not.
create function private.require_notice_needed(p_incident uuid, p_recipient text) returns void
language plpgsql stable security definer set search_path = '' as $$
declare d public.decisions;
begin
  if (private.latest_decision(p_incident)).id is null then
    raise exception 'Record a decision first' using errcode = 'P0001';
  end if;
  d := private.current_decision(p_incident);
  if d.id is null then
    raise exception 'The decision is out of date. Record a new decision first.' using errcode = 'P0001';
  end if;
  if p_recipient = 'commissioner' and not d.notify_commissioner
     or p_recipient = 'data_subjects' and not d.notify_subjects then
    raise exception 'The current decision does not require this notice' using errcode = 'P0001';
  end if;
  if p_recipient = 'commissioner_update' and not exists (select 1 from public.notifications
       where incident_id = p_incident and recipient = 'commissioner' and status = 'sent') then
    raise exception 'Extra information needs the first Commissioner notice to be sent' using errcode = 'P0001';
  end if;
end $$;

drop function public.save_notification_draft(uuid, text, jsonb, uuid);
create function public.save_notification_draft(p_incident uuid, p_recipient text, p_draft jsonb,
                                               p_notification uuid default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.incident_for_lead(p_incident);
  perform private.require_notice_needed(p_incident, p_recipient);
  if jsonb_typeof(coalesce(p_draft, '{}')) <> 'object' or length(p_draft::text) > 20000 then
    raise exception 'The draft is not valid or too long' using errcode = '22023';
  end if;

  if p_notification is null then
    -- one notice to the Commissioner and one to the people affected; extra
    -- information can be sent more than once, but one draft at a time
    if exists (select 1 from public.notifications where incident_id = p_incident and recipient = p_recipient
                 and (status <> 'sent' or p_recipient <> 'commissioner_update')) then
      raise exception 'This notice already has a draft. Open it instead.' using errcode = 'P0001';
    end if;
    insert into public.notifications (incident_id, recipient, draft_enc, created_by)
    values (p_incident, p_recipient, private.encrypt(coalesce(p_draft, '{}')::text), auth.uid())
    returning id into v_id;
  else
    update public.notifications set draft_enc = private.encrypt(coalesce(p_draft, '{}')::text), status = 'draft'
     where id = p_notification and incident_id = p_incident and recipient = p_recipient
       and status in ('draft','returned')
    returning id into v_id;
    if v_id is null then
      raise exception 'Only drafts or returned notices can be edited' using errcode = 'P0001';
    end if;
  end if;
  return v_id;
end $$;

create or replace function public.submit_notification(p_notification uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n public.notifications;
begin
  perform private.require_role('dp_lead');
  n := private.notification_for(p_notification, array['draft','returned']);
  perform private.require_notice_needed(n.incident_id, n.recipient);
  update public.notifications set status = 'pending_approval', review_note = null where id = p_notification;
end $$;

-- Separation of duties: only a manager approves, and never their own draft.
create or replace function public.approve_notification(p_notification uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n public.notifications;
begin
  perform private.require_role('manager');
  n := private.notification_for(p_notification, array['pending_approval']);
  if n.created_by = auth.uid() then
    raise exception 'You cannot approve a draft you wrote' using errcode = '42501';
  end if;
  perform private.require_notice_needed(n.incident_id, n.recipient);  -- the decision may have changed since
  update public.notifications set status = 'approved', approved_by = auth.uid(), approved_at = now()
   where id = p_notification;
end $$;

create or replace function public.record_notification_sent(p_notification uuid, p_sent_at timestamptz, p_method text,
                                                p_reference text default null, p_delay_reason text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare n public.notifications; i public.incidents; d public.decisions; v_all_sent boolean;
begin
  perform private.require_role('dp_lead');
  n := private.notification_for(p_notification, array['approved']);
  i := private.incident_for_lead(n.incident_id);
  if p_sent_at is null or p_sent_at > now() or p_sent_at < i.aware_at then
    raise exception 'Sent time must be between the awareness time and now' using errcode = '22023';
  end if;
  if coalesce(trim(p_method), '') = '' then
    raise exception 'Say how it was sent' using errcode = '22023';
  end if;

  -- Late Commissioner notice must say why (DBN Guideline: written reasons for delay).
  if n.recipient = 'commissioner' and p_sent_at > i.aware_at + interval '72 hours' then
    if length(trim(coalesce(p_delay_reason, i.delay_reason, ''))) < 10 then
      raise exception 'Sent after 72 hours: a reason for the delay is required' using errcode = '22023';
    end if;
    update public.incidents set delay_reason = coalesce(nullif(trim(p_delay_reason), ''), delay_reason)
     where id = i.id;
  end if;

  update public.notifications
     set status = 'sent', sent_at = p_sent_at, sent_by = auth.uid(),
         method = left(trim(p_method), 30), reference_no = left(nullif(trim(p_reference), ''), 40)
   where id = p_notification;

  d := private.current_decision(i.id);
  select d.id is not null and ((not d.notify_commissioner or exists (select 1 from public.notifications
            where incident_id = i.id and recipient = 'commissioner' and status = 'sent'))
     and (not d.notify_subjects or exists (select 1 from public.notifications
            where incident_id = i.id and recipient = 'data_subjects' and status = 'sent')))
    into v_all_sent;

  update public.incidents set status =
    case when v_all_sent then 'follow_up' else 'notified' end
   where id = i.id
     and private.status_rank(status) < private.status_rank(case when v_all_sent then 'follow_up' else 'notified' end);
end $$;

-- Every notice of an incident (or of the whole organisation), with its draft
-- decrypted. Compliance Officer and Manager only.
create function public.list_notices(p_incident uuid default null)
returns table (id uuid, incident_id uuid, incident_code text, incident_title text, recipient text,
               status text, draft jsonb, review_note text, created_by uuid, created_at timestamptz,
               approved_by uuid, approved_at timestamptz, sent_at timestamptz, sent_by uuid,
               method text, reference_no text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('dp_lead','manager');
  return query
  select n.id, n.incident_id, i.code::text, i.title::text, n.recipient::text, n.status::text,
         coalesce(private.decrypt(n.draft_enc)::jsonb, '{}'::jsonb), n.review_note, n.created_by, n.created_at,
         n.approved_by, n.approved_at, n.sent_at, n.sent_by, n.method::text, n.reference_no::text
  from public.notifications n join public.incidents i on i.id = n.incident_id
  where i.org_id = private.my_org() and (p_incident is null or n.incident_id = p_incident)
  order by n.created_at;
end $$;

-- ================================================================ tasks
-- Tasks are written through these actions only, like every other table.
drop policy task_insert on public.tasks;
drop policy task_update on public.tasks;
revoke insert, update on public.tasks from authenticated;

create function private.check_task(p_title text, p_due timestamptz) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if length(trim(coalesce(p_title, ''))) < 3 or length(trim(p_title)) > 160 then
    raise exception 'Say what needs to be done (3 to 160 characters)' using errcode = '22023';
  end if;
  if p_due is not null and p_due < now() - interval '1 minute' then
    raise exception 'The due date is in the past' using errcode = '22023';
  end if;
end $$;

create function public.add_task(p_incident uuid, p_title text, p_assignee uuid, p_due timestamptz)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.incident_for_lead(p_incident);
  perform private.check_task(p_title, p_due);
  insert into public.tasks (incident_id, title, assignee_id, due_at, created_by)
  values (p_incident, trim(p_title), p_assignee, p_due, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create function public.update_task(p_task uuid, p_title text, p_assignee uuid, p_due timestamptz)
returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tasks;
begin
  select * into t from public.tasks where id = p_task for update;
  if not found then
    raise exception 'Task not found' using errcode = 'P0002';
  end if;
  perform private.incident_for_lead(t.incident_id);
  if t.completed_at is not null then
    raise exception 'A finished task cannot be changed' using errcode = 'P0001';
  end if;
  perform private.check_task(p_title, case when p_due is distinct from t.due_at then p_due end);
  update public.tasks set title = trim(p_title), assignee_id = p_assignee, due_at = p_due where id = p_task;
end $$;

-- Tasks with the incident code, for the Tasks page. Staff see only their own
-- (and never the incident title, which they may not be allowed to read).
create function public.list_tasks()
returns table (id uuid, incident_id uuid, incident_code text, title text, assignee_id uuid,
               assignee_name text, due_at timestamptz, completed_at timestamptz,
               created_by uuid, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('staff','dp_lead','manager');
  return query
  select t.id, t.incident_id, i.code::text, t.title::text, t.assignee_id, p.full_name::text,
         t.due_at, t.completed_at, t.created_by, t.created_at
  from public.tasks t
  join public.incidents i on i.id = t.incident_id
  left join public.profiles p on p.id = t.assignee_id
  where i.org_id = private.my_org()
    and (private.has_role('dp_lead','manager') or t.assignee_id = auth.uid())
  order by t.completed_at nulls first, t.due_at nulls last, t.created_at;
end $$;

-- ================================================================ closing
create or replace function public.close_incident(p_incident uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.incidents;
begin
  i := private.incident_for_lead(p_incident);
  if (private.current_decision(p_incident)).id is null then
    raise exception 'Record a current decision before closing' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.tasks where incident_id = p_incident and completed_at is null) then
    raise exception 'Finish every task before closing' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.deadlines where incident_id = p_incident and status = 'open') then
    raise exception 'Every deadline must be met or not required before closing' using errcode = 'P0001';
  end if;
  update public.incidents set status = 'closed', closed_at = now() where id = p_incident;
end $$;

-- ================================================================ alerts
alter table public.alerts add column kind varchar(16) not null default 'deadline'
  check (kind in ('deadline','new_report','task','approval','returned','approved'));
update public.alerts set kind = 'new_report' where deadline_id is null;

create or replace function private.alert_new_incident() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.alerts (user_id, incident_id, level, kind, message)
  select p.id, new.id, 'info', 'new_report', left(format('%s reported: %s', new.code, new.title), 200)
  from public.profiles p
  where p.org_id = new.org_id and p.role = 'dp_lead' and p.is_active and p.id <> new.reported_by;
  return new;
end $$;

create function private.notice_name(p_recipient text) returns text
language sql immutable set search_path = '' as $$
  select case p_recipient when 'commissioner' then 'Commissioner notice'
                          when 'data_subjects' then 'Notice to the people affected'
                          else 'Extra information for the Commissioner' end
$$;

-- A new task, or a task given to someone else, tells the person who must do it.
create function private.alert_task() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.assignee_id is not null and new.assignee_id is distinct from auth.uid()
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) then
    insert into public.alerts (user_id, incident_id, level, kind, message)
    select new.assignee_id, new.incident_id, 'info', 'task', left(format('%s: new task for you: %s', i.code, new.title), 200)
    from public.incidents i where i.id = new.incident_id;
  end if;
  return null;
end $$;

create trigger tasks_alert after insert or update of assignee_id on public.tasks
  for each row execute function private.alert_task();

-- Approval steps tell the other side: managers when a draft waits for them,
-- the writer when it is approved or sent back.
create function private.alert_notice() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_code text := (select code from public.incidents where id = new.incident_id);
begin
  if new.status = old.status then
    return null;
  end if;
  if new.status = 'pending_approval' then
    insert into public.alerts (user_id, incident_id, level, kind, message)
    select p.id, new.incident_id, 'info', 'approval',
           left(format('%s: %s is waiting for your approval', v_code, private.notice_name(new.recipient)), 200)
    from public.profiles p
    where p.org_id = private.incident_org(new.incident_id) and p.role = 'manager' and p.is_active
      and p.id is distinct from new.created_by;
  elsif new.status in ('approved','returned') and new.created_by is not null then
    insert into public.alerts (user_id, incident_id, level, kind, message)
    values (new.created_by, new.incident_id, case new.status when 'returned' then 'warning' else 'info' end, new.status,
            left(case new.status
                   when 'approved' then format('%s: %s approved. Send it, then record it as sent.', v_code, private.notice_name(new.recipient))
                   else format('%s: %s sent back: %s', v_code, private.notice_name(new.recipient), new.review_note) end, 200));
  end if;
  return null;
end $$;

create trigger notifications_alert after update of status on public.notifications
  for each row execute function private.alert_notice();

-- ================================================================ breach register
-- Every incident, notified or not (PDPA guideline: kept for at least two years).
-- One row per incident; the newest decision is shown, flagged when out of date.
create function public.breach_register()
returns table (incident_id uuid, code text, title text, incident_type text, status text,
               aware_at timestamptz, reported_at timestamptz, individuals_affected int,
               data_types text[], sensitive boolean, decision text, decision_reason text,
               decided_at timestamptz, decision_current boolean,
               commissioner_sent_at timestamptz, subjects_sent_at timestamptz, delay_reason text,
               closed_at timestamptz, retain_until date)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('dp_lead','manager');
  return query
  select i.id, i.code::text, i.title::text, i.incident_type::text, i.status::text,
         i.aware_at, i.reported_at, i.individuals_affected,
         coalesce((select array_agg(distinct e.field_name_snapshot::text order by e.field_name_snapshot::text)
                     from public.exposed_fields e where e.incident_id = i.id), '{}'),
         coalesce((select bool_or(e.sensitive_snapshot) from public.exposed_fields e where e.incident_id = i.id), false),
         case when d.id is null then null
              when d.notify_subjects then 'Notify the Commissioner and the people affected'
              when d.notify_commissioner then 'Notify the Commissioner only'
              else 'Register only' end,
         d.reason, d.decided_at,
         d.id is not null and (private.current_decision(i.id)).id = d.id,
         (select min(n.sent_at) from public.notifications n where n.incident_id = i.id and n.recipient = 'commissioner' and n.status = 'sent'),
         (select min(n.sent_at) from public.notifications n where n.incident_id = i.id and n.recipient = 'data_subjects' and n.status = 'sent'),
         i.delay_reason, i.closed_at, i.retain_until
  from public.incidents i
  left join lateral (select * from public.decisions x where x.incident_id = i.id
                     order by x.decided_at desc, x.id desc limit 1) d on true
  where i.org_id = private.my_org()
  order by i.aware_at desc;
end $$;

-- ================================================================ permissions
revoke all on function private.current_decision(uuid), private.require_notice_needed(uuid, text),
  private.check_task(text, timestamptz), private.notice_name(text),
  private.alert_task(), private.alert_notice() from public, anon, authenticated;
revoke all on function public.save_notification_draft(uuid, text, jsonb, uuid), public.list_notices(uuid),
  public.add_task(uuid, text, uuid, timestamptz), public.update_task(uuid, text, uuid, timestamptz),
  public.list_tasks(), public.breach_register() from public, anon;
grant execute on function public.save_notification_draft(uuid, text, jsonb, uuid), public.list_notices(uuid),
  public.add_task(uuid, text, uuid, timestamptz), public.update_task(uuid, text, uuid, timestamptz),
  public.list_tasks(), public.breach_register() to authenticated;

-- Recalculate with the shared rule (no change expected).
select private.refresh_deadlines(id) from public.incidents;
