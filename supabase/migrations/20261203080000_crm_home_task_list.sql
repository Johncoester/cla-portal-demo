-- The all-owner task list was slow because every deal task called
-- private.crm_deal_visible, and a set of every visible deal is just as slow
-- on a single deal. This file does not change crm_acts_select.
-- An owner-filtered follow-up list still checks each of that owner's rows.
-- An all-owner page walks candidate tasks in due order and stops when the
-- page is full. A deal row is checked only if it is in that window.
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
  wrap text;
  definer boolean;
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
  select md5(p.prosrc), p.prosecdef into wrap, definer from pg_proc p
    where p.oid = 'public.crm_follow_ups(uuid,text,boolean)'::regprocedure;
  if wrap is distinct from 'aea7c63dbb1578ef87c19d568d5ca7cb' or coalesce(definer, false) then
    raise exception 'drift: public.crm_follow_ups is not the live invoker wrapper (md5 %)', wrap;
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

drop function public.crm_follow_ups(uuid, text, boolean);
drop function private.rpc_crm_follow_ups(uuid, text, boolean);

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
  src text;
  pol_md5 text;
  definer boolean;
begin
  select md5(coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') || '|' || coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), ''))
    into pol_md5
    from pg_policy pol
    where pol.polrelid = 'public.crm_activities'::regclass and pol.polname = 'crm_acts_select';
  if pol_md5 is distinct from 'e2853799074ecea0d0334e2d5f1cca2c' then
    raise exception 'readback: crm_acts_select changed (md5 %)', pol_md5;
  end if;
  select p.prosrc, p.prosecdef into src, definer from pg_proc p
    where p.oid = 'public.crm_follow_ups(uuid,text,boolean,integer,integer)'::regprocedure;
  if coalesce(definer, false) then
    raise exception 'readback: public.crm_follow_ups is security definer';
  end if;
  if position('private.rpc_crm_follow_ups' in src) = 0 then
    raise exception 'readback: the public follow-up list does not call the private one';
  end if;
  select p.prosrc into src from pg_proc p
    where p.oid = 'private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer)'::regprocedure;
  if position('crm_visible_deal_ids' in src) > 0 then
    raise exception 'readback: follow-ups build the visible-deal set';
  end if;
  if position('private.crm_deal_visible(a.entity_id)' in src) = 0 or position('private.crm_deal_visible(rec.entity_id)' in src) = 0 then
    raise exception 'readback: follow-ups lost the per-row deal check';
  end if;
  if position('exit pages when taken >= lim' in src) = 0 or position('limit batch' in src) = 0 then
    raise exception 'readback: the all-owner page does not stop early';
  end if;
  if has_function_privilege('public', 'public.crm_follow_ups(uuid,text,boolean,integer,integer)', 'execute')
     or has_function_privilege('public', 'private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer)', 'execute') then
    raise exception 'readback: PUBLIC can execute a follow-up function';
  end if;
  if not has_function_privilege('authenticated', 'public.crm_follow_ups(uuid,text,boolean,integer,integer)', 'execute')
     or not has_function_privilege('authenticated', 'private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer)', 'execute') then
    raise exception 'readback: authenticated cannot execute follow-ups';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role')
     and not has_function_privilege('service_role', 'public.crm_follow_ups(uuid,text,boolean,integer,integer)', 'execute') then
    raise exception 'readback: service_role cannot execute public.crm_follow_ups';
  end if;
end
$readback$;

commit;
