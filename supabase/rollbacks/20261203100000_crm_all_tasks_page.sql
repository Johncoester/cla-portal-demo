-- Puts the follow-up list back to the paged body from 20261203080000.
-- Drops the task due-date index added with the all-tasks page.
-- The public wrapper is SECURITY INVOKER again, with the same grants.
-- crm_acts_select is not changed.
-- TEST only. Never production.
begin;
set local lock_timeout = '3s';

do $guard$
declare
  body_md5 text;
  definer boolean;
begin
  if to_regprocedure('private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer,jsonb)') is null then
    raise exception 'rollback refused: the 6-argument follow-up list is not installed';
  end if;
  select md5(p.prosrc), p.prosecdef into body_md5, definer from pg_proc p
    where p.oid = 'public.crm_follow_ups(uuid,text,boolean,integer,integer,jsonb)'::regprocedure;
  if coalesce(definer, false) then
    raise exception 'rollback refused: public.crm_follow_ups is security definer';
  end if;
end
$guard$;

drop index if exists public.crm_activities_task_due_idx;
drop index if exists public.crm_activities_task_other_due_idx;
drop index if exists public.crm_activities_task_deal_due_idx;
drop index if exists public.crm_activities_task_owner_other_idx;
drop function public.crm_follow_ups(uuid, text, boolean, integer, integer, jsonb);
drop function private.rpc_crm_follow_ups(uuid, text, boolean, integer, integer, jsonb);

create function private.rpc_crm_follow_ups(p_owner uuid default null, p_status text default 'open', p_all boolean default false, p_limit integer default null, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, extensions
as $rpc_crm_follow_ups$
declare
  lim integer := case when coalesce(p_limit, 50) > 0 then coalesce(p_limit, 50) else null end;
  skip_n integer := greatest(coalesce(p_offset, 0), 0);
  batch integer := 200;
  step integer := 0;
  got integer;
  passed integer := 0;
  taken integer := 0;
  rec public.crm_activities;
  out jsonb := '[]'::jsonb;
  piece jsonb;
begin
  perform private.crm_need();
  if not p_all or lim is null then
    return coalesce((select jsonb_agg(to_jsonb(a) || jsonb_build_object('ownerName', coalesce(private.crm_name(a.owner_id), ''), 'open', a.status <> 'Completed', 'overdue', a.status <> 'Completed' and a.due_date < private.crm_today(),
        'reminderDue', a.status <> 'Completed' and a.reminder and a.reminder_at <= (now() at time zone 'America/New_York'),
        'parentName', case a.entity when 'lead' then (select btrim(first_name || ' ' || last_name) from public.crm_leads where id = a.entity_id) when 'contact' then (select btrim(first_name || ' ' || last_name) from public.contacts where id = a.entity_id)
          when 'account' then (select name from public.crm_accounts where id = a.entity_id) else (select name from public.crm_opportunities where id = a.entity_id) end)
      order by (a.status <> 'Completed' and a.due_date < private.crm_today()) desc, a.due_date, a.id)
      from (
        select * from public.crm_activities
        where kind = 'task'
          and (p_status = 'all' or (p_status = 'open' and status <> 'Completed') or (p_status = 'done' and status = 'Completed' and not cancelled) or (p_status = 'cancelled' and cancelled))
          and (p_all or owner_id = coalesce(p_owner, private.effective_uid()))
        offset 0
      ) a
      where a.entity is distinct from 'deal' or private.crm_deal_visible(a.entity_id)), '[]'::jsonb);
  end if;
  <<pages>>
  loop
    got := 0;
    for rec in
      select * from public.crm_activities
      where kind = 'task'
        and (p_status = 'all' or (p_status = 'open' and status <> 'Completed') or (p_status = 'done' and status = 'Completed' and not cancelled) or (p_status = 'cancelled' and cancelled))
      order by (status <> 'Completed' and due_date < private.crm_today()) desc, due_date, id
      offset step
      limit batch
    loop
      got := got + 1;
      if rec.entity is distinct from 'deal' or private.crm_deal_visible(rec.entity_id) then
        if passed >= skip_n and taken < lim then
          piece := to_jsonb(rec) || jsonb_build_object('ownerName', coalesce(private.crm_name(rec.owner_id), ''), 'open', rec.status <> 'Completed', 'overdue', rec.status <> 'Completed' and rec.due_date < private.crm_today(),
            'reminderDue', rec.status <> 'Completed' and rec.reminder and rec.reminder_at <= (now() at time zone 'America/New_York'),
            'parentName', case rec.entity when 'lead' then (select btrim(first_name || ' ' || last_name) from public.crm_leads where id = rec.entity_id) when 'contact' then (select btrim(first_name || ' ' || last_name) from public.contacts where id = rec.entity_id)
              when 'account' then (select name from public.crm_accounts where id = rec.entity_id) else (select name from public.crm_opportunities where id = rec.entity_id) end);
          out := out || jsonb_build_array(piece);
          taken := taken + 1;
        end if;
        passed := passed + 1;
        exit pages when taken >= lim;
      end if;
    end loop;
    exit when got < batch;
    step := step + batch;
  end loop pages;
  return out;
end
$rpc_crm_follow_ups$;

create function public.crm_follow_ups(p_owner uuid default null, p_status text default 'open', p_all boolean default false, p_limit integer default null, p_offset integer default 0)
returns jsonb
language plpgsql
stable
set search_path = pg_catalog, public, extensions
as $crm_follow_ups$
begin
  return private.rpc_crm_follow_ups(p_owner, p_status, p_all, p_limit, p_offset);
end
$crm_follow_ups$;

revoke all on function private.rpc_crm_follow_ups(uuid, text, boolean, integer, integer) from public, anon;
revoke all on function public.crm_follow_ups(uuid, text, boolean, integer, integer) from public, anon;
grant execute on function private.rpc_crm_follow_ups(uuid, text, boolean, integer, integer) to postgres, authenticated;
grant execute on function public.crm_follow_ups(uuid, text, boolean, integer, integer) to postgres, authenticated;
do $grant_service$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.crm_follow_ups(uuid, text, boolean, integer, integer) to service_role;
  end if;
end
$grant_service$;

do $readback$
declare
  body_md5 text;
  wrap text;
  definer boolean;
  pol_md5 text;
begin
  select md5(p.prosrc) into body_md5 from pg_proc p
    where p.oid = 'private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer)'::regprocedure;
  if body_md5 is distinct from '9d657f8b14ccfbcb12611335f00119ce' then
    raise exception 'rollback readback: private follow-ups md5 %', body_md5;
  end if;
  select md5(p.prosrc), p.prosecdef into wrap, definer from pg_proc p
    where p.oid = 'public.crm_follow_ups(uuid,text,boolean,integer,integer)'::regprocedure;
  if wrap is distinct from 'db11f17c67f9f95b7a8f9184c984a9b0' or coalesce(definer, false) then
    raise exception 'rollback readback: public follow-ups md5 % definer %', wrap, definer;
  end if;
  select md5(coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') || '|' || coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), ''))
    into pol_md5
    from pg_policy pol
    where pol.polrelid = 'public.crm_activities'::regclass and pol.polname = 'crm_acts_select';
  if pol_md5 is distinct from 'e2853799074ecea0d0334e2d5f1cca2c' then
    raise exception 'rollback readback: crm_acts_select changed (md5 %)', pol_md5;
  end if;
  if to_regclass('public.crm_activities_task_due_idx') is not null
     or to_regclass('public.crm_activities_task_other_due_idx') is not null
     or to_regclass('public.crm_activities_task_deal_due_idx') is not null
     or to_regclass('public.crm_activities_task_owner_other_idx') is not null then
    raise exception 'rollback readback: a task page index is still there';
  end if;
  if to_regprocedure('private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer,jsonb)') is not null then
    raise exception 'rollback readback: the 6-argument follow-up list is still installed';
  end if;
  if has_function_privilege('public', 'public.crm_follow_ups(uuid,text,boolean,integer,integer)', 'execute')
     or has_function_privilege('public', 'private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer)', 'execute') then
    raise exception 'rollback readback: PUBLIC can execute a follow-up function';
  end if;
  if not has_function_privilege('authenticated', 'public.crm_follow_ups(uuid,text,boolean,integer,integer)', 'execute')
     or not has_function_privilege('authenticated', 'private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer)', 'execute') then
    raise exception 'rollback readback: authenticated cannot execute follow-ups';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role')
     and not has_function_privilege('service_role', 'public.crm_follow_ups(uuid,text,boolean,integer,integer)', 'execute') then
    raise exception 'rollback readback: service_role cannot execute public.crm_follow_ups';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role')
     and has_function_privilege('service_role', 'private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer)', 'execute') then
    raise exception 'rollback readback: service_role can execute the private follow-up function';
  end if;
end
$readback$;

commit;
