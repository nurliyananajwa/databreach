-- QA round of 8 Dec 2026, and the lighter Manager role (option B).
--
-- H1  The Compliance Officer can correct when the business found out, before
--     the decision, with a reason kept on the incident.
-- H2  Once a notice is recorded as sent, a new decision must still include
--     that recipient.
-- H3  The last active Compliance Officer cannot be deactivated or moved to
--     another role; if none is active, Managers hear about new reports.
-- M1  While a notice waits for approval, Managers get the 24 h and 6 h warnings.
-- M4  The person who gave a task is told when it is done, with an optional note.
-- B   Only the Commissioner notice needs approval. With under 6 hours left,
--     the Compliance Officer may send it without approval, giving a reason;
--     Managers are told.

-- ================================================================ H1
alter table public.incidents add column aware_change_reason text;

drop function public.set_awareness_time(uuid, timestamptz);
create function public.set_awareness_time(p_incident uuid, p_aware_at timestamptz, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
declare i public.incidents;
begin
  i := private.incident_for_lead(p_incident);
  if p_aware_at is null or p_aware_at > i.reported_at then
    raise exception 'The time the business found out cannot be after the report was made' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 10 then
    raise exception 'Say why the time is being changed (at least 10 characters)' using errcode = '22023';
  end if;
  if (private.latest_decision(p_incident)).id is not null then
    raise exception 'The time is locked once a decision is recorded' using errcode = 'P0001';
  end if;
  update public.incidents
     set aware_at = p_aware_at, aware_change_reason = left(trim(p_reason), 300)
   where id = p_incident;
end $$;

-- ================================================================ H2
create or replace function public.record_decision(p_incident uuid, p_notify_commissioner boolean,
                                                  p_notify_subjects boolean, p_reason text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare s record; v_id uuid;
begin
  perform private.incident_for_lead(p_incident);
  select * into s from public.suggested_decision(p_incident);
  if s.assessment_run is null then
    raise exception 'Run the assessment first' using errcode = 'P0001';
  end if;
  if s.pending_judgements > 0 then
    raise exception 'Answer every judgement question before deciding' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 10 then
    raise exception 'A reason of at least 10 characters is required' using errcode = '22023';
  end if;
  if p_notify_subjects and not p_notify_commissioner then
    raise exception 'If the people affected must be told, the Commissioner must be told too' using errcode = '22023';
  end if;
  if not p_notify_commissioner and exists (select 1 from public.notifications
       where incident_id = p_incident and recipient = 'commissioner' and status = 'sent') then
    raise exception 'The Commissioner has already been told, so the decision must still include the Commissioner' using errcode = 'P0001';
  end if;
  if not p_notify_subjects and exists (select 1 from public.notifications
       where incident_id = p_incident and recipient = 'data_subjects' and status = 'sent') then
    raise exception 'The people affected have already been told, so the decision must still include them' using errcode = 'P0001';
  end if;

  insert into public.decisions (incident_id, assessment_run, suggested_commissioner, suggested_subjects,
                                notify_commissioner, notify_subjects, reason, decided_by)
  values (p_incident, s.assessment_run, s.notify_commissioner, s.notify_subjects,
          p_notify_commissioner, p_notify_subjects, trim(p_reason), auth.uid())
  returning id into v_id;

  update public.incidents set status = 'decided'
   where id = p_incident and private.status_rank(status) < private.status_rank('decided');
  return v_id;
end $$;

-- ================================================================ H3
create function private.keeps_a_lead(p_user uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select 1 from public.profiles where id = p_user and role = 'dp_lead' and is_active)
     and not exists (select 1 from public.profiles
                     where org_id = private.my_org() and role = 'dp_lead' and is_active and id <> p_user) then
    raise exception 'This is the only active Compliance Officer. Make someone else Compliance Officer first.' using errcode = 'P0001';
  end if;
end $$;

create or replace function public.set_user_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role('manager');
  if p_user = auth.uid() then
    raise exception 'You cannot change your own role' using errcode = '42501';
  end if;
  if p_role not in ('staff','dp_lead','manager') then
    raise exception 'Invalid role' using errcode = '22023';
  end if;
  if p_role <> 'dp_lead' then
    perform private.keeps_a_lead(p_user);
  end if;
  update public.profiles set role = p_role where id = p_user and org_id = private.my_org();
  if not found then
    raise exception 'User not found' using errcode = 'P0002';
  end if;
end $$;

create or replace function public.set_user_active(p_user uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role('manager');
  if p_user = auth.uid() then
    raise exception 'You cannot deactivate yourself' using errcode = '42501';
  end if;
  if not p_active then
    perform private.keeps_a_lead(p_user);
  end if;
  update public.profiles set is_active = p_active where id = p_user and org_id = private.my_org();
  if not found then
    raise exception 'User not found' using errcode = 'P0002';
  end if;
end $$;

-- A new report tells the Compliance Officers; if none can be told (none
-- active, or the only one reported it), the Managers are told instead.
create or replace function private.alert_new_incident() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.alerts (user_id, incident_id, level, kind, message)
  select p.id, new.id, 'info', 'new_report', left(format('%s reported: %s', new.code, new.title), 200)
  from public.profiles p
  where p.org_id = new.org_id and p.role = 'dp_lead' and p.is_active and p.id <> new.reported_by;
  if not found then
    insert into public.alerts (user_id, incident_id, level, kind, message)
    select p.id, new.id, 'warning', 'new_report',
           left(format('%s reported: %s. No Compliance Officer can take it.', new.code, new.title), 200)
    from public.profiles p
    where p.org_id = new.org_id and p.role = 'manager' and p.is_active and p.id <> new.reported_by;
  end if;
  return new;
end $$;

-- ================================================================ M1
-- Compliance Officers get every warning; Managers get the overdue ones, and
-- also the 24 h and 6 h ones while a notice is waiting for their approval.
create or replace function private.generate_alerts() returns int
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  with due as (
    select d.id as deadline_id, d.incident_id, d.type, d.due_at, i.org_id, i.code,
           case when now() > d.due_at                         then 'overdue'
                when d.due_at - now() <= interval '6 hours'   then 'warning'
                when d.due_at - now() <= interval '24 hours'  then 'info' end as level,
           exists (select 1 from public.notifications n
                   where n.incident_id = d.incident_id and n.status = 'pending_approval'
                     and n.recipient = case d.type when 'commissioner_72h' then 'commissioner'
                                                   when 'subjects_7d' then 'data_subjects'
                                                   else 'commissioner_update' end) as waiting
    from public.deadlines d
    join public.incidents i on i.id = d.incident_id
    where d.status = 'open' and not d.provisional and i.status <> 'closed'
  ), who as (
    select due.*, p.id as user_id
    from due join public.profiles p on p.org_id = due.org_id and p.is_active
    where due.level is not null
      and (p.role = 'dp_lead' or (p.role = 'manager' and (due.level = 'overdue' or due.waiting)))
  ), ins as (
    insert into public.alerts (user_id, incident_id, deadline_id, level, message)
    select user_id, incident_id, deadline_id, level,
           left(format('%s: %s %s%s', code,
             case type when 'commissioner_72h' then 'Commissioner notice'
                       when 'subjects_7d'      then 'Notice to individuals'
                       else 'Follow-up information' end,
             case level when 'overdue' then 'is OVERDUE'
                        when 'warning' then 'is due in under 6 hours'
                        else 'is due in under 24 hours' end,
             case when waiting and level <> 'overdue' then ' and is waiting for approval' else '' end), 200)
    from who
    on conflict (deadline_id, user_id, level) do nothing
    returning 1
  )
  select count(*) into v_count from ins;
  return v_count;
end $$;

-- ================================================================ M4
alter table public.tasks add column done_note text check (length(done_note) <= 300);

drop function public.complete_task(uuid);
create function public.complete_task(p_task uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tasks;
begin
  perform private.require_role('staff','dp_lead','manager');
  select * into t from public.tasks where id = p_task for update;
  if not found or private.incident_org(t.incident_id) is distinct from private.my_org()
     or not (t.assignee_id = auth.uid() or private.has_role('dp_lead')) then
    raise exception 'Task not found' using errcode = 'P0002';
  end if;
  update public.tasks set completed_at = coalesce(completed_at, now()),
         done_note = coalesce(done_note, left(nullif(trim(p_note), ''), 300))
   where id = p_task;
end $$;

create function private.alert_task_done() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.completed_at is null and new.completed_at is not null
     and new.created_by is not null and new.created_by is distinct from auth.uid() then
    insert into public.alerts (user_id, incident_id, level, kind, message)
    select new.created_by, new.incident_id, 'info', 'task',
           left(format('%s: task done by %s: %s%s', i.code, coalesce(p.full_name, 'someone'), new.title,
                       coalesce(' (' || new.done_note || ')', '')), 200)
    from public.incidents i left join public.profiles p on p.id = auth.uid()
    where i.id = new.incident_id;
  end if;
  return null;
end $$;
create trigger tasks_done_alert after update of completed_at on public.tasks
  for each row execute function private.alert_task_done();

drop function public.list_tasks();
create function public.list_tasks()
returns table (id uuid, incident_id uuid, incident_code text, title text, assignee_id uuid,
               assignee_name text, due_at timestamptz, completed_at timestamptz,
               created_by uuid, created_at timestamptz, done_note text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('staff','dp_lead','manager');
  return query
  select t.id, t.incident_id, i.code::text, t.title::text, t.assignee_id, p.full_name::text,
         t.due_at, t.completed_at, t.created_by, t.created_at, t.done_note
  from public.tasks t
  join public.incidents i on i.id = t.incident_id
  left join public.profiles p on p.id = t.assignee_id
  where i.org_id = private.my_org()
    and (private.has_role('dp_lead','manager') or t.assignee_id = auth.uid())
  order by t.completed_at nulls first, t.due_at nulls last, t.created_at;
end $$;

-- ================================================================ B: lighter approval
alter table public.notifications add column sent_without_approval text;

create or replace function public.submit_notification(p_notification uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n public.notifications;
begin
  perform private.require_role('dp_lead');
  n := private.notification_for(p_notification, array['draft','returned']);
  if n.recipient <> 'commissioner' then
    raise exception 'Only the Commissioner notice needs approval. Record this one as sent when it goes out.' using errcode = 'P0001';
  end if;
  perform private.require_notice_needed(n.incident_id, n.recipient);
  update public.notifications set status = 'pending_approval', review_note = null where id = p_notification;
end $$;

drop function public.record_notification_sent(uuid, timestamptz, text, text, text);
create function public.record_notification_sent(p_notification uuid, p_sent_at timestamptz, p_method text,
                                                p_reference text default null, p_delay_reason text default null,
                                                p_without_approval text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare n public.notifications; i public.incidents; d public.decisions; v_all_sent boolean; v_skip text;
begin
  perform private.require_role('dp_lead');
  n := private.notification_for(p_notification, array['draft','returned','pending_approval','approved']);
  i := private.incident_for_lead(n.incident_id);
  perform private.require_notice_needed(i.id, n.recipient);

  -- The Commissioner notice needs a Manager's approval, unless under 6 hours
  -- are left: then it may go out without it, with a reason.
  if n.recipient = 'commissioner' and n.status <> 'approved' then
    if now() < i.aware_at + interval '66 hours' then
      raise exception 'The Commissioner notice needs a Manager''s approval first' using errcode = 'P0001';
    end if;
    v_skip := trim(coalesce(p_without_approval, ''));
    if length(v_skip) < 10 then
      raise exception 'Say why it is going out without approval (at least 10 characters)' using errcode = '22023';
    end if;
  end if;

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
         method = left(trim(p_method), 30), reference_no = left(nullif(trim(p_reference), ''), 40),
         sent_without_approval = left(nullif(v_skip, ''), 300)
   where id = p_notification;

  if v_skip <> '' then
    insert into public.alerts (user_id, incident_id, level, kind, message)
    select p.id, i.id, 'warning', 'approved',
           left(format('%s: Commissioner notice sent without approval: %s', i.code, v_skip), 200)
    from public.profiles p where p.org_id = i.org_id and p.role = 'manager' and p.is_active;
  end if;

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

drop function public.list_notices(uuid);
create function public.list_notices(p_incident uuid default null)
returns table (id uuid, incident_id uuid, incident_code text, incident_title text, recipient text,
               status text, draft jsonb, review_note text, created_by uuid, created_at timestamptz,
               approved_by uuid, approved_at timestamptz, sent_at timestamptz, sent_by uuid,
               method text, reference_no text, sent_without_approval text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('dp_lead','manager');
  return query
  select n.id, n.incident_id, i.code::text, i.title::text, n.recipient::text, n.status::text,
         coalesce(private.decrypt(n.draft_enc)::jsonb, '{}'::jsonb), n.review_note, n.created_by, n.created_at,
         n.approved_by, n.approved_at, n.sent_at, n.sent_by, n.method::text, n.reference_no::text,
         n.sent_without_approval
  from public.notifications n join public.incidents i on i.id = n.incident_id
  where i.org_id = private.my_org() and (p_incident is null or n.incident_id = p_incident)
  order by n.created_at;
end $$;

-- ================================================================ grants
revoke all on function private.keeps_a_lead(uuid), private.alert_task_done() from public, anon, authenticated;
revoke all on function public.set_awareness_time(uuid, timestamptz, text), public.complete_task(uuid, text),
  public.list_tasks(), public.list_notices(uuid),
  public.record_notification_sent(uuid, timestamptz, text, text, text, text) from public, anon;
grant execute on function public.set_awareness_time(uuid, timestamptz, text), public.complete_task(uuid, text),
  public.list_tasks(), public.list_notices(uuid),
  public.record_notification_sent(uuid, timestamptz, text, text, text, text) to authenticated;
