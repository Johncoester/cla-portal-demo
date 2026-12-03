-- Puts the task-list policy and the follow-up function back to the bodies
-- this migration replaced. The per-row deal check returns. The page limit goes away.
begin;
set local lock_timeout = '3s';

do $guard$
declare
  src text;
  pol text;
begin
  select coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') into pol
    from pg_policy pol
    where pol.polrelid = 'public.crm_activities'::regclass and pol.polname = 'crm_acts_select';
  if position('crm_visible_deal_ids' in pol) = 0 then
    raise exception 'drift: crm_acts_select is not the set-based list';
  end if;
  if to_regprocedure('private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer)') is null then
    raise exception 'drift: the paged follow-up function is missing';
  end if;
  select p.prosrc into src from pg_proc p
    where p.oid = 'private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer)'::regprocedure;
  if position('crm_visible_deal_ids' in src) = 0 then
    raise exception 'drift: follow-ups are not the set-based body';
  end if;
end
$guard$;

drop policy crm_acts_select on public.crm_activities;
create policy crm_acts_select on public.crm_activities for select to authenticated
  using (((SELECT private.crm_user() AS crm_user) AND ((entity IS DISTINCT FROM 'deal'::text) OR private.crm_deal_visible(entity_id))));

drop function public.crm_follow_ups(uuid, text, boolean, integer, integer);
drop function private.rpc_crm_follow_ups(uuid, text, boolean, integer, integer);

create function private.rpc_crm_follow_ups(p_owner uuid default null, p_status text default 'open', p_all boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, extensions
as $rpc_crm_follow_ups$
begin perform private.crm_need();
  return coalesce((select jsonb_agg(to_jsonb(a) || jsonb_build_object('ownerName', coalesce(private.crm_name(a.owner_id), ''), 'open', a.status <> 'Completed', 'overdue', a.status <> 'Completed' and a.due_date < private.crm_today(),
      'reminderDue', a.status <> 'Completed' and a.reminder and a.reminder_at <= (now() at time zone 'America/New_York'),
      'parentName', case a.entity when 'lead' then (select btrim(first_name || ' ' || last_name) from public.crm_leads where id = a.entity_id) when 'contact' then (select btrim(first_name || ' ' || last_name) from public.contacts where id = a.entity_id)
        when 'account' then (select name from public.crm_accounts where id = a.entity_id) else (select name from public.crm_opportunities where id = a.entity_id) end)
    order by (a.status <> 'Completed' and a.due_date < private.crm_today()) desc, a.due_date)
    from (
      select * from public.crm_activities
      where kind = 'task'
        and (p_status = 'all' or (p_status = 'open' and status <> 'Completed') or (p_status = 'done' and status = 'Completed' and not cancelled) or (p_status = 'cancelled' and cancelled))
        and (p_all or owner_id = coalesce(p_owner, private.effective_uid()))
      offset 0
    ) a
    where a.entity is distinct from 'deal' or private.crm_deal_visible(a.entity_id)), '[]'::jsonb); end $rpc_crm_follow_ups$;

create function public.crm_follow_ups(p_owner uuid default null, p_status text default 'open', p_all boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, extensions
as $crm_follow_ups$
begin
  return private.rpc_crm_follow_ups(p_owner, p_status, p_all);
end $crm_follow_ups$;

revoke all on function public.crm_follow_ups(uuid, text, boolean) from public, anon;
grant execute on function public.crm_follow_ups(uuid, text, boolean) to authenticated;

do $readback$
declare
  body_md5 text;
  pol_md5 text;
begin
  select md5(p.prosrc) into body_md5 from pg_proc p
    where p.oid = 'private.rpc_crm_follow_ups(uuid,text,boolean)'::regprocedure;
  if body_md5 is distinct from '3e08ef070a41f336879b8dbaa7ef4035' then
    raise exception 'rollback readback: rpc_crm_follow_ups md5 %', body_md5;
  end if;
  select md5(coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') || '|' || coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), ''))
    into pol_md5
    from pg_policy pol
    where pol.polrelid = 'public.crm_activities'::regclass and pol.polname = 'crm_acts_select';
  if pol_md5 is distinct from 'e2853799074ecea0d0334e2d5f1cca2c' then
    raise exception 'rollback readback: crm_acts_select md5 %', pol_md5;
  end if;
end
$readback$;

commit;
