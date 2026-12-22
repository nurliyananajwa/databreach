-- Migration 22: the last three details of the breach register (DBN Guideline
-- 14.1): the root cause, the containment measures and the system affected.
--
--   root cause    typed on the incident page
--   containment   typed there or taken from the sent Commissioner notice,
--                 the newest first; otherwise what the report itself says
--   system        read from the linked data sets, never typed
--
-- Same storage and rules as migration 21, which must be run first. Replaces its
-- three functions; no table or existing data changes. Safe to run twice.
begin;

drop function if exists public.register_details(uuid);
drop function if exists private.register_details_of(uuid);
drop function if exists public.save_register_details(uuid, text, text, text);

create function private.register_details_of(p_incident uuid)
returns table (data_records text, chronology text, likely_consequences text,
               root_cause text, containment_measures text, systems_affected text)
language plpgsql stable security definer set search_path = '' as $$
declare v_own jsonb; v_own_at timestamptz; v_sent jsonb; v_sent_at timestamptz; v_new jsonb; v_old jsonb; v_reported text;
begin
  select private.decrypt(i.register_enc)::jsonb, i.register_at, private.decrypt(i.containment_enc)
    into v_own, v_own_at, v_reported
    from public.incidents i where i.id = p_incident;
  select private.decrypt(n.draft_enc)::jsonb, n.sent_at into v_sent, v_sent_at
    from public.notifications n
   where n.incident_id = p_incident and n.recipient = 'commissioner' and n.status = 'sent'
   order by n.sent_at desc limit 1;
  if v_sent_at is null or v_own_at > v_sent_at then
    v_new := v_own;  v_old := v_sent;
  else
    v_new := v_sent; v_old := v_own;
  end if;
  return query select
    coalesce(nullif(trim(v_new ->> 'data_records'), ''),         nullif(trim(v_old ->> 'data_records'), '')),
    coalesce(nullif(trim(v_new ->> 'chronology'), ''),           nullif(trim(v_old ->> 'chronology'), '')),
    coalesce(nullif(trim(v_new ->> 'likely_consequences'), ''),  nullif(trim(v_old ->> 'likely_consequences'), '')),
    nullif(trim(v_own ->> 'root_cause'), ''),
    coalesce(nullif(trim(v_new ->> 'containment_measures'), ''), nullif(trim(v_old ->> 'containment_measures'), ''),
             nullif(trim(v_reported), '')),
    (select string_agg(s.name || ' (' || s.storage_location || ')', '; ' order by s.name)
       from public.incident_data_sets l join public.data_sets s on s.id = l.data_set_id
      where l.incident_id = p_incident);
end $$;

-- One incident, or every incident of the organisation. Compliance Officer and Manager only.
create function public.register_details(p_incident uuid default null)
returns table (incident_id uuid, data_records text, chronology text, likely_consequences text,
               root_cause text, containment_measures text, systems_affected text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('dp_lead','manager');
  return query
  select i.id, d.data_records, d.chronology, d.likely_consequences, d.root_cause, d.containment_measures, d.systems_affected
  from public.incidents i cross join lateral private.register_details_of(i.id) d
  where i.org_id = private.my_org() and (p_incident is null or i.id = p_incident);
end $$;

-- Allowed on a closed incident too (migration 21). A detail left out of the call
-- keeps its saved text, so the pages from before this migration still work.
drop function if exists public.save_register_details(uuid, text, text, text, text, text);
create function public.save_register_details(p_incident uuid, p_data_records text, p_chronology text,
                                              p_likely_consequences text, p_root_cause text default null,
                                              p_containment_measures text default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.incident_for_lead(p_incident, true);
  if greatest(length(p_data_records), length(p_chronology), length(p_likely_consequences),
              length(p_root_cause), length(p_containment_measures)) > 2000 then
    raise exception 'Each detail can be at most 2,000 characters' using errcode = '22023';
  end if;
  if concat(trim(p_data_records), trim(p_chronology), trim(p_likely_consequences),
            trim(p_root_cause), trim(p_containment_measures)) = '' then
    raise exception 'Fill in at least one detail' using errcode = '22023';
  end if;
  update public.incidents
     set register_enc = private.encrypt((coalesce(private.decrypt(register_enc)::jsonb, '{}')
           || jsonb_strip_nulls(jsonb_build_object(
                'data_records', trim(p_data_records), 'chronology', trim(p_chronology),
                'likely_consequences', trim(p_likely_consequences), 'root_cause', trim(p_root_cause),
                'containment_measures', trim(p_containment_measures))))::text),
         register_at = now()
   where id = p_incident;
end $$;

revoke all on function private.register_details_of(uuid) from public, anon, authenticated;
revoke all on function public.register_details(uuid), public.save_register_details(uuid, text, text, text, text, text) from public, anon;
grant execute on function public.register_details(uuid), public.save_register_details(uuid, text, text, text, text, text) to authenticated;

commit;
notify pgrst, 'reload schema';
