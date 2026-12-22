-- Migration 19: tell a reporter, for their own reports only, whether the
-- current decision needs any notice. Staff can't read decisions (RLS), so
-- without this their Home and My reports pages showed "Notify" as still in
-- progress for incidents where nobody had to be told.
--
-- Additive only: one new read-only function and its grant. No table, policy
-- or data changes. It returns one yes/no per report, never the decision's
-- reason, the assessment or who decided.

create or replace function public.my_report_steps()
returns table (incident_id uuid, no_notice boolean)
language sql stable security definer set search_path = '' as $$
  select i.id,
         coalesce((select not (d.notify_commissioner or d.notify_subjects)
                   from public.decisions d
                   where d.incident_id = i.id
                   order by d.decided_at desc
                   limit 1), false)
  from public.incidents i
  where i.reported_by = auth.uid()
    and i.org_id = private.my_org()
$$;

revoke all on function public.my_report_steps() from public, anon;
grant execute on function public.my_report_steps() to authenticated;
