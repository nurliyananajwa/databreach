-- Sprint 5: saved incident reports with an approval step.
-- The Compliance Officer prepares a report for a period; the database freezes
-- a copy of its data (snapshot), so the PDF always shows what was approved,
-- even if incidents change later. A Manager (never the preparer) approves it,
-- or sends it back with a note. Approved reports cannot be changed or deleted.

create table public.reports (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organisations(id),
  ref_no           varchar(20) not null,
  period_from      date not null,
  period_to        date not null,
  incident_type    varchar(30),
  stage            varchar(20),
  recommendations  text not null default '',
  snapshot         jsonb not null,
  status           varchar(16) not null default 'prepared' check (status in ('prepared','returned','approved')),
  review_note      text,
  prepared_by      uuid references public.profiles(id),
  prepared_at      timestamptz not null default now(),
  approved_by      uuid references public.profiles(id),
  approved_at      timestamptz,
  unique (org_id, ref_no),
  check (period_from <= period_to),
  check (length(recommendations) <= 4000)
);
create index on public.reports (org_id, prepared_at desc);

alter table public.reports enable row level security;
create policy report_read on public.reports for select to authenticated
  using (org_id = private.my_org() and private.has_role('dp_lead','manager'));
grant select on public.reports to authenticated;   -- writes only through the actions below

-- Alerts about reports have no incident; they lead to the report.
alter table public.alerts drop constraint alerts_kind_check;
alter table public.alerts add constraint alerts_kind_check
  check (kind in ('deadline','new_report','task','approval','returned','approved','report_approval','report_approved','report_returned'));
alter table public.alerts add column report_id uuid references public.reports(id);
alter table public.alerts alter column incident_id drop not null;
alter table public.alerts add constraint alerts_about_something check (incident_id is not null or report_id is not null);


-- An approved report is final.
create function private.report_locked() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Reports cannot be deleted' using errcode = '42501';
  end if;
  if old.status = 'approved' then
    raise exception 'An approved report cannot be changed' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger reports_locked before update or delete on public.reports
  for each row execute function private.report_locked();

-- The frozen data of a report: register rows in the period (and type and
-- stage), their tasks, notices and newest assessment. Built in the database so
-- a report cannot be fed made-up numbers.
create function private.report_snapshot(p_from date, p_to date, p_type text, p_stage text)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_rows jsonb; v_ids uuid[];
begin
  select coalesce(jsonb_agg(to_jsonb(r) order by r.aware_at desc), '[]'), coalesce(array_agg(r.incident_id), '{}')
    into v_rows, v_ids
  from public.breach_register() r
  where (r.aware_at at time zone 'Asia/Kuala_Lumpur')::date between p_from and p_to
    and (p_type is null or r.incident_type = p_type)
    and (p_stage is null or r.status = p_stage);

  return jsonb_build_object(
    'taken_at', now(),
    'org_name', (select name from public.organisations where id = private.my_org()),
    'rows', v_rows,
    'tasks', coalesce((select jsonb_agg(jsonb_build_object(
        'incident_id', t.incident_id, 'title', t.title, 'assignee', p.full_name,
        'due_at', t.due_at, 'completed_at', t.completed_at) order by t.created_at)
      from public.tasks t left join public.profiles p on p.id = t.assignee_id
      where t.incident_id = any(v_ids)), '[]'),
    'notices', coalesce((select jsonb_agg(jsonb_build_object(
        'incident_id', n.incident_id, 'recipient', n.recipient, 'status', n.status,
        'sent_at', n.sent_at, 'sent_by', p.full_name) order by n.created_at)
      from public.notifications n left join public.profiles p on p.id = n.sent_by
      where n.incident_id = any(v_ids)), '[]'),
    'criteria', coalesce((select jsonb_agg(jsonb_build_object(
        'incident_id', a.incident_id, 'code', c.code, 'result', a.result))
      from public.assessments a join public.criteria c on c.id = a.criterion_id
      where a.incident_id = any(v_ids)
        and a.run_no = (select max(run_no) from public.assessments x where x.incident_id = a.incident_id)), '[]'),
    'fields', coalesce((select jsonb_agg(jsonb_build_object(
        'incident_id', e.incident_id, 'name', e.field_name_snapshot, 'category', e.category_snapshot,
        'sensitive', e.sensitive_snapshot))
      from public.exposed_fields e where e.incident_id = any(v_ids)), '[]')
  );
end $$;

create function private.check_report(p_from date, p_to date, p_type text, p_stage text, p_recommendations text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'Choose a period: the start must be before the end' using errcode = '22023';
  end if;
  if p_to - p_from > 1100 then
    raise exception 'A report can cover at most three years' using errcode = '22023';
  end if;
  if p_type is not null and p_type not in ('unauthorised_access','lost_stolen','wrong_recipient','accidental_disclosure','malware','insider_misuse','other') then
    raise exception 'Unknown incident type' using errcode = '22023';
  end if;
  if p_stage is not null and p_stage not in ('reported','assessing','decided','notified','follow_up','closed') then
    raise exception 'Unknown stage' using errcode = '22023';
  end if;
  if length(coalesce(p_recommendations, '')) > 4000 then
    raise exception 'Recommendations are too long (4,000 characters at most)' using errcode = '22023';
  end if;
end $$;

create function private.report_log(p_report uuid, p_action text, p_details jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_log (org_id, actor_id, table_name, record_id, action, details)
  values (private.my_org(), auth.uid(), 'reports', p_report, p_action, p_details);
$$;

create function public.prepare_report(p_from date, p_to date, p_type text, p_stage text, p_recommendations text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_org uuid := private.my_org(); v_year text := to_char(now() at time zone 'Asia/Kuala_Lumpur', 'YYYY'); v_ref text;
begin
  perform private.require_role('dp_lead');
  perform private.check_report(p_from, p_to, nullif(p_type, ''), nullif(p_stage, ''), p_recommendations);
  perform pg_advisory_xact_lock(hashtext('reports:' || v_org::text));   -- one reference number at a time
  select format('DBR-%s-%s', v_year, lpad((count(*) + 1)::text, 2, '0')) into v_ref
    from public.reports where org_id = v_org and ref_no like format('DBR-%s-%%', v_year);
  insert into public.reports (org_id, ref_no, period_from, period_to, incident_type, stage, recommendations, snapshot, prepared_by)
  values (v_org, v_ref, p_from, p_to, nullif(p_type, ''), nullif(p_stage, ''), trim(coalesce(p_recommendations, '')),
          private.report_snapshot(p_from, p_to, nullif(p_type, ''), nullif(p_stage, '')), auth.uid())
  returning id into v_id;
  perform private.report_log(v_id, 'insert', jsonb_build_object('after', jsonb_build_object('ref_no', v_ref, 'period_from', p_from, 'period_to', p_to)));
  insert into public.alerts (user_id, report_id, level, kind, message)
  select p.id, v_id, 'info', 'report_approval', left(format('Report %s is waiting for your approval', v_ref), 200)
  from public.profiles p where p.org_id = v_org and p.role = 'manager' and p.is_active;
  return v_id;
end $$;

-- Before approval: change the recommendations, and take a fresh copy of the data.
create function public.update_report(p_report uuid, p_recommendations text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.reports;
begin
  perform private.require_role('dp_lead');
  select * into r from public.reports where id = p_report and org_id = private.my_org() for update;
  if not found then raise exception 'Report not found' using errcode = 'P0002'; end if;
  if r.status = 'approved' then raise exception 'An approved report cannot be changed' using errcode = 'P0001'; end if;
  perform private.check_report(r.period_from, r.period_to, r.incident_type, r.stage, p_recommendations);
  update public.reports set recommendations = trim(coalesce(p_recommendations, '')),
         snapshot = private.report_snapshot(r.period_from, r.period_to, r.incident_type, r.stage),
         status = 'prepared', review_note = null, prepared_by = auth.uid(), prepared_at = now()
   where id = p_report;
  perform private.report_log(p_report, 'update', jsonb_build_object('after', jsonb_build_object('status', 'prepared')));
  if r.status = 'returned' then
    insert into public.alerts (user_id, report_id, level, kind, message)
    select p.id, r.id, 'info', 'report_approval', left(format('Report %s is waiting for your approval', r.ref_no), 200)
    from public.profiles p where p.org_id = r.org_id and p.role = 'manager' and p.is_active;
  end if;
end $$;

-- Separation of duties: a Manager approves, never the person who prepared it.
create function public.approve_report(p_report uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.reports;
begin
  perform private.require_role('manager');
  select * into r from public.reports where id = p_report and org_id = private.my_org() for update;
  if not found then raise exception 'Report not found' using errcode = 'P0002'; end if;
  if r.status <> 'prepared' then raise exception 'Only a prepared report can be approved' using errcode = 'P0001'; end if;
  if r.prepared_by = auth.uid() then raise exception 'You cannot approve a report you prepared' using errcode = '42501'; end if;
  update public.reports set status = 'approved', approved_by = auth.uid(), approved_at = now() where id = p_report;
  perform private.report_log(p_report, 'update', jsonb_build_object('after', jsonb_build_object('status', 'approved')));
  if r.prepared_by is not null then
    insert into public.alerts (user_id, report_id, level, kind, message)
    values (r.prepared_by, r.id, 'info', 'report_approved', left(format('Report %s was approved', r.ref_no), 200));
  end if;
end $$;

create function public.return_report(p_report uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.reports;
begin
  perform private.require_role('manager');
  if length(trim(coalesce(p_note, ''))) < 5 then
    raise exception 'Say what needs to change' using errcode = '22023';
  end if;
  select * into r from public.reports where id = p_report and org_id = private.my_org() for update;
  if not found then raise exception 'Report not found' using errcode = 'P0002'; end if;
  if r.status <> 'prepared' then raise exception 'Only a prepared report can be sent back' using errcode = 'P0001'; end if;
  update public.reports set status = 'returned', review_note = left(trim(p_note), 500) where id = p_report;
  perform private.report_log(p_report, 'update', jsonb_build_object('after', jsonb_build_object('status', 'returned', 'review_note', left(trim(p_note), 500))));
  if r.prepared_by is not null then
    insert into public.alerts (user_id, report_id, level, kind, message)
    values (r.prepared_by, r.id, 'warning', 'report_returned', left(format('Report %s sent back: %s', r.ref_no, trim(p_note)), 200));
  end if;
end $$;

revoke all on function private.report_locked(), private.report_snapshot(date, date, text, text),
  private.check_report(date, date, text, text, text), private.report_log(uuid, text, jsonb)
  from public, anon, authenticated;
revoke all on function public.prepare_report(date, date, text, text, text), public.update_report(uuid, text),
  public.approve_report(uuid), public.return_report(uuid, text) from public, anon;
grant execute on function public.prepare_report(date, date, text, text, text), public.update_report(uuid, text),
  public.approve_report(uuid), public.return_report(uuid, text) to authenticated;
