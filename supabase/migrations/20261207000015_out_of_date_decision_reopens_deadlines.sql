-- Sprint 3 fix: a "register only" (or "Commissioner only") decision must not keep
-- deadlines switched off once it is out of date. Before this, adding exposed data
-- after the decision left every deadline "not required", so Home and the deadline
-- alerts stayed quiet even when the 72 hours to the Commissioner were running.
-- Now an out-of-date decision is ignored: the deadlines are open again, still
-- counted from when the business became aware, until a new decision is recorded.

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

  select * into d from public.decisions where incident_id = p_incident
  order by decided_at desc, id desc limit 1;

  -- An out-of-date decision switches nothing off (Sprint 3 fix, migration 15).
  -- Same rule as the app's "Decision out of date": the exposed data changed
  -- after the last assessment, or a newer assessment run exists.
  if d.id is not null and (i.needs_reassessment or d.assessment_run <
       (select coalesce(max(run_no), 0) from public.assessments where incident_id = p_incident)) then
    d := null;
  end if;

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

-- Recalculate when a decision goes out of date or becomes current again.
create trigger deadlines_on_reassessment after update of needs_reassessment on public.incidents
  for each row execute function private.trg_refresh_deadlines();
create trigger deadlines_on_assessment after insert on public.assessments
  for each row execute function private.trg_refresh_deadlines();

-- Incidents already affected (for example data changed after a decision before this fix).
select private.refresh_deadlines(id) from public.incidents;
