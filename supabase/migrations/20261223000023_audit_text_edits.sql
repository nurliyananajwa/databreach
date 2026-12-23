-- 23. The audit log also records edits to encrypted text.
-- Found by testing (23 Dec): the audit trigger leaves encrypted columns out, so an
-- edit that changed ONLY encrypted text (an incident's description or containment,
-- the text of a notice draft) left no entry at all. Now the entry says which text was
-- saved, by whom and when. The text itself is still never copied into the log.
-- Also: nobody, not even the database owner, can empty the log or the other
-- append-only tables with TRUNCATE. Safe to run more than once.

CREATE OR REPLACE FUNCTION private.audit_row()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_org uuid;
  v_details jsonb;
  k text;
  v_text jsonb;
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

  -- encrypted text: note which columns were saved, never what they say
  if tg_op = 'UPDATE' then
    select jsonb_agg(left(k2, -4) order by k2) into v_text from jsonb_object_keys(v_new) k2
    where k2 like '%\_enc' and v_new -> k2 is distinct from v_old -> k2;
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
    if v_text is not null then
      v_details := jsonb_set(v_details, '{after,text_saved}', v_text);
    end if;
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
end $function$;

-- The form sends both texts every time: only the one that really changed is saved again,
-- so the log does not say more than what happened.
create or replace function public.update_incident_text(p_incident uuid, p_description text default null, p_containment text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.incident_for_lead(p_incident);
  update public.incidents set
    description_enc = case when nullif(trim(p_description), '') is distinct from private.decrypt(description_enc)
      then coalesce(private.encrypt(nullif(trim(p_description), '')), description_enc) else description_enc end,
    containment_enc = case when nullif(trim(p_containment), '') is distinct from private.decrypt(containment_enc)
      then coalesce(private.encrypt(nullif(trim(p_containment), '')), containment_enc) else containment_enc end
  where id = p_incident;
end $$;

do $$ declare t text; begin
  foreach t in array array['audit_log', 'data_set_versions', 'assessments', 'decisions'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_no_truncate', t);
    execute format('create trigger %I before truncate on public.%I for each statement execute function private.block_change()', t || '_no_truncate', t);
  end loop;
end $$;

-- Supabase gives new tables every permission by default. Row-level security already refused
-- these writes; now the reports table and the deadline view only allow reading, like the rest.
revoke all on public.reports, public.deadline_status from anon, authenticated;
grant select on public.reports, public.deadline_status to authenticated;
