-- Sprint 3 fix: a decision must come from an assessment of what is exposed NOW.
-- Before this, the exposed fields or the number of people could change after an
-- assessment, and record_decision still accepted the old result (for example
-- "register only" after a financial field and 5,000 people were added).

alter table public.incidents
  add column needs_reassessment boolean not null default false;

-- Any change to the confirmed fields (confirm_exposure replaces them every time,
-- so a new number of people is caught too) makes the last assessment out of date.
create function private.exposure_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.incidents set needs_reassessment = true
   where id = coalesce(new.incident_id, old.incident_id) and not needs_reassessment;
  return null;
end $$;

create trigger exposure_changed after insert or delete on public.exposed_fields
  for each row execute function private.exposure_changed();

-- A new assessment run makes it current again.
create function private.exposure_assessed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.incidents set needs_reassessment = false
   where id = new.incident_id and needs_reassessment;
  return null;
end $$;

create trigger exposure_assessed after insert on public.assessments
  for each row execute function private.exposure_assessed();

create function private.decision_needs_current_assessment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.incidents where id = new.incident_id and needs_reassessment) then
    raise exception 'The exposed data changed after the last assessment. Run the assessment again.'
      using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger decision_needs_current_assessment before insert on public.decisions
  for each row execute function private.decision_needs_current_assessment();

-- Unlinking a data set also removes the fields confirmed from it.
create function private.unlink_exposed_fields() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.exposed_fields e using public.data_fields f
   where e.incident_id = old.incident_id and e.data_field_id = f.id and f.data_set_id = old.data_set_id;
  return null;
end $$;

create trigger unlink_exposed_fields after delete on public.incident_data_sets
  for each row execute function private.unlink_exposed_fields();

revoke all on function private.exposure_changed(), private.exposure_assessed(),
  private.decision_needs_current_assessment(), private.unlink_exposed_fields()
  from public, anon, authenticated;
