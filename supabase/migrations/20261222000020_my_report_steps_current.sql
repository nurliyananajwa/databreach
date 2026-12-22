-- Migration 20: my_report_steps() must ignore a decision that is out of date.
--
-- Migration 19 used the newest decision, even when the exposed data had changed
-- since. The reporter then still saw "Decided: nobody needs to be told" while
-- the deadlines were running again. It now uses private.current_decision, the
-- same rule as the deadlines, the notices and the incident page.
--
-- Replaces one read-only function. No table, policy or data changes.

create or replace function public.my_report_steps()
returns table (incident_id uuid, no_notice boolean)
language sql stable security definer set search_path = '' as $$
  select i.id,
         coalesce((select not (d.notify_commissioner or d.notify_subjects)
                   from private.current_decision(i.id) d
                   where d.id is not null), false)
  from public.incidents i
  where i.reported_by = auth.uid()
    and i.org_id = private.my_org()
$$;
