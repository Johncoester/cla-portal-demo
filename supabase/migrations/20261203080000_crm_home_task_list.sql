-- CRM Home and the all-tasks list were slow because every deal task called
-- private.crm_deal_visible on its own. This file asks for the visible deals
-- once (private.crm_visible_deal_ids, which already separates demo and real
-- files) and keeps the first 50 rows when someone asks for every owner's tasks.
-- Stamp 20261203080000 sorts after TEST's newest applied file, 20261203052536.
-- lock_timeout is 3 seconds. Not applied by this pull request.
-- TEST only, after merge. Never production.
-- Rollback: supabase/rollbacks/20261203080000_crm_home_task_list.sql
begin;
set local lock_timeout = '3s';

do $guard$
declare
  body_md5 text;
  pol_md5 text;
  vis text;
begin
  if to_regprocedure('private.crm_visible_deal_ids()') is null then
    raise exception 'drift: private.crm_visible_deal_ids() is missing';
  end if;
  if to_regprocedure('private.crm_deal_visible(uuid)') is null then
    raise exception 'drift: private.crm_deal_visible(uuid) is missing';
  end if;
  select md5(p.prosrc) into body_md5 from pg_proc p
    where p.oid = 'private.crm_deal_visible(uuid)'::regprocedure;
  if body_md5 is distinct from '81e5020f9f5edf51f5513c7b288b0f9c' then
    raise exception 'drift: crm_deal_visible is not the demo-split body (md5 %)', body_md5;
  end if;
  select p.prosrc into vis from pg_proc p where p.oid = 'private.crm_visible_deal_ids()'::regprocedure;
  if position('d.is_demo = w.is_demo' in vis) = 0 then
    raise exception 'drift: crm_visible_deal_ids does not separate demo and real files';
  end if;
  select md5(p.prosrc) into body_md5 from pg_proc p
    where p.oid = 'private.rpc_crm_follow_ups(uuid,text,boolean)'::regprocedure;
  if body_md5 is distinct from '3e08ef070a41f336879b8dbaa7ef4035' then
    raise exception 'drift: rpc_crm_follow_ups is not the filters-first body (md5 %)', body_md5;
  end if;
  select md5(coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') || '|' || coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), ''))
    into pol_md5
    from pg_policy pol
    where pol.polrelid = 'public.crm_activities'::regclass and pol.polname = 'crm_acts_select';
  if pol_md5 is distinct from 'e2853799074ecea0d0334e2d5f1cca2c' then
    raise exception 'drift: crm_acts_select is not the per-row deal gate (md5 %)', pol_md5;
  end if;
end
$guard$;

drop policy crm_acts_select on public.crm_activities;
create policy crm_acts_select on public.crm_activities for select to authenticated
  using (((SELECT private.crm_user() AS crm_user) AND ((entity IS DISTINCT FROM 'deal'::text) OR (entity_id IN (SELECT private.crm_visible_deal_ids() AS crm_visible_deal_ids)))));

drop function public.crm_follow_ups(uuid, text, boolean);
drop function private.rpc_crm_follow_ups(uuid, text, boolean);

create function private.rpc_crm_follow_ups(p_owner uuid default null, p_status text default 'open', p_all boolean default false, p_limit integer default null, p_offset integer default 0)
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
      select a.*
      from (
        select * from public.crm_activities
        where kind = 'task'
          and (p_status = 'all' or (p_status = 'open' and status <> 'Completed') or (p_status = 'done' and status = 'Completed' and not cancelled) or (p_status = 'cancelled' and cancelled))
          and (p_all or owner_id = coalesce(p_owner, private.effective_uid()))
        offset 0
      ) a
      where a.entity is distinct from 'deal' or a.entity_id in (select private.crm_visible_deal_ids())
      order by (a.status <> 'Completed' and a.due_date < private.crm_today()) desc, a.due_date
      limit case when p_all and coalesce(p_limit, 50) > 0 then coalesce(p_limit, 50) else null end
      offset case when p_all then greatest(coalesce(p_offset, 0), 0) else 0 end
    ) a), '[]'::jsonb); end $rpc_crm_follow_ups$;

create function public.crm_follow_ups(p_owner uuid default null, p_status text default 'open', p_all boolean default false, p_limit integer default null, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, extensions
as $crm_follow_ups$
begin
  return private.rpc_crm_follow_ups(p_owner, p_status, p_all, p_limit, p_offset);
end $crm_follow_ups$;

revoke all on function private.rpc_crm_follow_ups(uuid, text, boolean, integer, integer) from public, anon;
revoke all on function public.crm_follow_ups(uuid, text, boolean, integer, integer) from public, anon;
grant execute on function public.crm_follow_ups(uuid, text, boolean, integer, integer) to authenticated;

do $readback$
declare
  src text;
  pol text;
begin
  select coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') into pol
    from pg_policy pol
    where pol.polrelid = 'public.crm_activities'::regclass and pol.polname = 'crm_acts_select';
  if position('crm_visible_deal_ids' in pol) = 0 or position('crm_deal_visible' in pol) > 0 then
    raise exception 'readback: the task list still checks each deal on its own: %', pol;
  end if;
  if position('crm_user' in pol) = 0 or position('IS DISTINCT FROM' in pol) = 0 then
    raise exception 'readback: a non-deal task is no longer left to the CRM user check: %', pol;
  end if;
  select p.prosrc into src from pg_proc p
    where p.oid = 'private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer)'::regprocedure;
  if position('offset 0' in src) = 0 or position('crm_visible_deal_ids' in src) = 0 or position('crm_deal_visible' in src) > 0 then
    raise exception 'readback: follow-ups no longer filter first or still call crm_deal_visible';
  end if;
  if position('coalesce(p_limit, 50)' in src) = 0 then
    raise exception 'readback: an all-owner follow-up list is not limited to a page';
  end if;
  if position('private.' in pg_get_functiondef('public.crm_follow_ups(uuid,text,boolean,integer,integer)'::regprocedure)) = 0 then
    raise exception 'readback: the public follow-up list does not call the private one';
  end if;
end
$readback$;

commit;
