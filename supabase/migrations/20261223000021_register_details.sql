-- Migration 21: three more details in the breach register (DBN Guideline 14.1):
-- the number of data records, the order of events and the likely consequences.
--
-- They are kept on the incident, because the register must also cover breaches
-- that need no notice. When a Commissioner notice has been sent, the register
-- uses its text too: for each detail the newest one written wins, and an empty
-- one never hides the other.
--
-- They are free text about a breach, so they are stored encrypted and kept out
-- of breach_register(): saved reports copy that function's rows as plain text.
--
-- Adds two columns and three functions. Changes no existing data. Safe to run twice.
begin;

alter table public.incidents
  add column if not exists register_enc bytea,        -- {data_records, chronology, likely_consequences}
  add column if not exists register_at  timestamptz;  -- last saved; this is what the audit log shows

create or replace function private.register_details_of(p_incident uuid)
returns table (data_records text, chronology text, likely_consequences text)
language plpgsql stable security definer set search_path = '' as $$
declare v_own jsonb; v_own_at timestamptz; v_sent jsonb; v_sent_at timestamptz; v_new jsonb; v_old jsonb;
begin
  select private.decrypt(i.register_enc)::jsonb, i.register_at into v_own, v_own_at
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
    coalesce(nullif(trim(v_new ->> 'data_records'), ''),        nullif(trim(v_old ->> 'data_records'), '')),
    coalesce(nullif(trim(v_new ->> 'chronology'), ''),          nullif(trim(v_old ->> 'chronology'), '')),
    coalesce(nullif(trim(v_new ->> 'likely_consequences'), ''), nullif(trim(v_old ->> 'likely_consequences'), ''));
end $$;

-- One incident, or every incident of the organisation. Compliance Officer and Manager only.
create or replace function public.register_details(p_incident uuid default null)
returns table (incident_id uuid, data_records text, chronology text, likely_consequences text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('dp_lead','manager');
  return query
  select i.id, d.data_records, d.chronology, d.likely_consequences
  from public.incidents i cross join lateral private.register_details_of(i.id) d
  where i.org_id = private.my_org() and (p_incident is null or i.id = p_incident);
end $$;

-- Allowed on a closed incident too: the register is kept for two years after
-- closing and must be complete. The audit log records who saved it and when.
create or replace function public.save_register_details(p_incident uuid, p_data_records text,
                                                        p_chronology text, p_likely_consequences text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.incident_for_lead(p_incident, true);
  if greatest(length(p_data_records), length(p_chronology), length(p_likely_consequences)) > 2000 then
    raise exception 'Each detail can be at most 2,000 characters' using errcode = '22023';
  end if;
  if concat(trim(p_data_records), trim(p_chronology), trim(p_likely_consequences)) = '' then
    raise exception 'Fill in at least one detail' using errcode = '22023';
  end if;
  update public.incidents
     set register_enc = private.encrypt(jsonb_build_object(
           'data_records', trim(p_data_records), 'chronology', trim(p_chronology),
           'likely_consequences', trim(p_likely_consequences))::text),
         register_at = now()
   where id = p_incident;
end $$;

revoke all on function private.register_details_of(uuid) from public, anon, authenticated;
revoke all on function public.register_details(uuid), public.save_register_details(uuid, text, text, text) from public, anon;
grant execute on function public.register_details(uuid), public.save_register_details(uuid, text, text, text) to authenticated;

commit;
notify pgrst, 'reload schema';
