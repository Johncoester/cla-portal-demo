-- Page every owner's tasks without walking deal tasks the caller cannot see.
-- Who can see every deal of their side comes from crm_deal_scope_all (an admin,
-- or a role granted both crm and crm_all_deals, including a Preprocessor).
-- That person always walks tasks in due order and stops at one page, the same
-- early stop as before. A Sales Person reads the deals they are on, with no
-- visibility call per deal, and the visibility check runs only on the page
-- that comes back. Anyone else sees no deal tasks. A cursor continues
-- after the last row, so a deep page does not recheck the rows already shown.
-- crm_acts_select is not changed. The public wrapper stays SECURITY INVOKER.
-- Stamp 20261203100000 sorts after TEST's newest applied file, 20261203092732.
-- lock_timeout is 3 seconds. Not applied by this pull request.
-- TEST only, after merge. Never production.
-- Rollback: supabase/rollbacks/20261203100000_crm_all_tasks_page.sql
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
    where p.oid = 'private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer)'::regprocedure;
  if body_md5 is distinct from '9d657f8b14ccfbcb12611335f00119ce' then
    raise exception 'drift: rpc_crm_follow_ups is not the paged body from 520 (md5 %)', body_md5;
  end if;
  select md5(p.prosrc), p.prosecdef into wrap, definer from pg_proc p
    where p.oid = 'public.crm_follow_ups(uuid,text,boolean,integer,integer)'::regprocedure;
  if wrap is distinct from 'db11f17c67f9f95b7a8f9184c984a9b0' or coalesce(definer, false) then
    raise exception 'drift: public.crm_follow_ups is not the invoker wrapper from 520 (md5 %)', wrap;
  end if;
  select md5(coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') || '|' || coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), ''))
    into pol_md5
    from pg_policy pol
    where pol.polrelid = 'public.crm_activities'::regclass and pol.polname = 'crm_acts_select';
  if pol_md5 is distinct from 'e2853799074ecea0d0334e2d5f1cca2c' then
    raise exception 'drift: crm_acts_select is not the per-row deal gate (md5 %)', pol_md5;
  end if;
  select md5(p.prosrc) into body_md5 from pg_proc p
    where p.oid = 'private.can_access_deal(uuid)'::regprocedure;
  if body_md5 is distinct from '0394ce9baead7596343b6d98147fd46e' then
    raise exception 'drift: can_access_deal is not the live body (md5 %)', body_md5;
  end if;
  select md5(p.prosrc) into body_md5 from pg_proc p
    where p.oid = 'private.crm_deal_scope_all()'::regprocedure;
  if body_md5 is distinct from '2f96e12547b34723d12cee10a1ebfdc1' then
    raise exception 'drift: crm_deal_scope_all is not the live body (md5 %)', body_md5;
  end if;
end
$guard$;

create index if not exists crm_activities_task_due_idx
  on public.crm_activities (due_date, id)
  where kind = 'task';
create index if not exists crm_activities_task_other_due_idx
  on public.crm_activities (due_date, id)
  where kind = 'task' and entity is distinct from 'deal';
create index if not exists crm_activities_task_deal_due_idx
  on public.crm_activities (entity_id, due_date, id)
  where kind = 'task' and entity = 'deal';
create index if not exists crm_activities_task_owner_other_idx
  on public.crm_activities (owner_id, due_date, id)
  where kind = 'task' and entity is distinct from 'deal';

drop function public.crm_follow_ups(uuid, text, boolean, integer, integer);
drop function private.rpc_crm_follow_ups(uuid, text, boolean, integer, integer);

create function private.rpc_crm_follow_ups(p_owner uuid default null, p_status text default 'open', p_all boolean default false, p_limit integer default null, p_offset integer default 0, p_cursor jsonb default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, extensions
as $rpc_crm_follow_ups$
declare
  lim integer;
  skip_n integer := greatest(coalesce(p_offset, 0), 0);
  batch integer := 200;
  step integer := 0;
  got integer;
  passed integer := 0;
  taken integer := 0;
  rec public.crm_activities;
  out jsonb := '[]'::jsonb;
  piece jsonb;
  vis uuid[] := '{}';
  seeking boolean := false;
  scope_all boolean := false;
  sales boolean := false;
  today date;
  cur_overdue boolean := false;
  cur_due date;
  cur_id uuid;
  demo boolean;
  uid uuid;
begin
  perform private.crm_need();
  perform set_config('plan_cache_mode', 'force_custom_plan', true);
  if p_all then
    lim := case when p_limit is null then 50 when p_limit > 0 then p_limit else null end;
  else
    lim := case when p_limit is null or p_limit <= 0 then null else p_limit end;
  end if;
  if p_cursor is not null and nullif(p_cursor->>'id', '') is not null then
    seeking := true;
    skip_n := 0;
    cur_overdue := coalesce((p_cursor->>'overdue')::boolean, false);
    cur_due := nullif(p_cursor->>'due', '')::date;
    cur_id := nullif(p_cursor->>'id', '')::uuid;
  end if;
  today := private.crm_today();
  demo := private.viewer_is_demo();
  uid := private.effective_uid();
  sales := private.me_role() = 'Sales Person';
  -- The same switch crm_deal_visible uses. Anyone this returns true for walks
  -- tasks in order and stops at one page. A count of deals is not the switch:
  -- TEST has a few hundred deals, and calling the check on each of them is the slow path.
  scope_all := private.crm_deal_scope_all();
  if sales then
    select coalesce(array_agg(s.deal_id), '{}') into vis
      from public.deal_sales_people s
      join public.deals d on d.id = s.deal_id
      where s.sales_id = uid and d.is_demo = demo;
  end if;
  if not p_all then
    if lim is null then
      return coalesce((select jsonb_agg(to_jsonb(a) || jsonb_build_object('ownerName', coalesce(private.crm_name(a.owner_id), ''), 'open', a.status <> 'Completed', 'overdue', coalesce(a.status <> 'Completed' and a.due_date < today, false),
          'reminderDue', a.status <> 'Completed' and a.reminder and a.reminder_at <= (now() at time zone 'America/New_York'),
          'parentName', case a.entity when 'lead' then (select btrim(first_name || ' ' || last_name) from public.crm_leads where id = a.entity_id) when 'contact' then (select btrim(first_name || ' ' || last_name) from public.contacts where id = a.entity_id)
            when 'account' then (select name from public.crm_accounts where id = a.entity_id) else (select name from public.crm_opportunities where id = a.entity_id) end)
        order by coalesce(a.status <> 'Completed' and a.due_date < today, false) desc, a.due_date, a.id)
        from public.crm_activities a
        where a.kind = 'task'
          and (p_status = 'all' or (p_status = 'open' and a.status <> 'Completed') or (p_status = 'done' and a.status = 'Completed' and not a.cancelled) or (p_status = 'cancelled' and a.cancelled))
          and a.owner_id = coalesce(p_owner, uid)
          and (a.entity is distinct from 'deal'
            or (sales and a.entity_id = any(vis))
            or (scope_all and not sales and exists (select 1 from public.deals dx where dx.id = a.entity_id and dx.is_demo = demo)))), '[]'::jsonb);
    end if;
    return coalesce((select jsonb_agg(to_jsonb(a) || jsonb_build_object('ownerName', coalesce(private.crm_name(a.owner_id), ''), 'open', a.status <> 'Completed', 'overdue', coalesce(a.status <> 'Completed' and a.due_date < today, false),
        'reminderDue', a.status <> 'Completed' and a.reminder and a.reminder_at <= (now() at time zone 'America/New_York'),
        'parentName', case a.entity when 'lead' then (select btrim(first_name || ' ' || last_name) from public.crm_leads where id = a.entity_id) when 'contact' then (select btrim(first_name || ' ' || last_name) from public.contacts where id = a.entity_id)
          when 'account' then (select name from public.crm_accounts where id = a.entity_id) else (select name from public.crm_opportunities where id = a.entity_id) end)
      order by coalesce(a.status <> 'Completed' and a.due_date < today, false) desc, a.due_date, a.id)
      from (
        select * from public.crm_activities a
        where a.kind = 'task'
          and (p_status = 'all' or (p_status = 'open' and a.status <> 'Completed') or (p_status = 'done' and a.status = 'Completed' and not a.cancelled) or (p_status = 'cancelled' and a.cancelled))
          and a.owner_id = coalesce(p_owner, uid)
          and (a.entity is distinct from 'deal'
            or (sales and a.entity_id = any(vis))
            or (scope_all and not sales and exists (select 1 from public.deals dx where dx.id = a.entity_id and dx.is_demo = demo)))
        order by coalesce(a.status <> 'Completed' and a.due_date < today, false) desc, a.due_date, a.id
        offset skip_n
        limit lim
      ) a
      where a.entity is distinct from 'deal' or private.crm_deal_visible(a.entity_id)), '[]'::jsonb);
  end if;
  if not scope_all then
    return coalesce((select jsonb_agg(to_jsonb(a) || jsonb_build_object('ownerName', coalesce(private.crm_name(a.owner_id), ''), 'open', a.status <> 'Completed', 'overdue', coalesce(a.status <> 'Completed' and a.due_date < today, false),
        'reminderDue', a.status <> 'Completed' and a.reminder and a.reminder_at <= (now() at time zone 'America/New_York'),
        'parentName', case a.entity when 'lead' then (select btrim(first_name || ' ' || last_name) from public.crm_leads where id = a.entity_id) when 'contact' then (select btrim(first_name || ' ' || last_name) from public.contacts where id = a.entity_id)
          when 'account' then (select name from public.crm_accounts where id = a.entity_id) else (select name from public.crm_opportunities where id = a.entity_id) end)
      order by coalesce(a.status <> 'Completed' and a.due_date < today, false) desc, a.due_date, a.id)
      from (
        select * from (
          select * from public.crm_activities
          where kind = 'task' and entity is distinct from 'deal'
            and (p_status = 'all' or (p_status = 'open' and status <> 'Completed') or (p_status = 'done' and status = 'Completed' and not cancelled) or (p_status = 'cancelled' and cancelled))
          union all
          select * from public.crm_activities
          where kind = 'task' and entity = 'deal' and entity_id = any(vis)
            and (p_status = 'all' or (p_status = 'open' and status <> 'Completed') or (p_status = 'done' and status = 'Completed' and not cancelled) or (p_status = 'cancelled' and cancelled))
        ) u
        where not seeking or (
            (not coalesce(u.status <> 'Completed' and u.due_date < today, false))::int,
            coalesce(u.due_date, date '9999-12-31'),
            u.id
          ) > (
            (not cur_overdue)::int,
            coalesce(cur_due, date '9999-12-31'),
            cur_id
          )
        order by coalesce(u.status <> 'Completed' and u.due_date < today, false) desc, u.due_date, u.id
        offset skip_n
        limit lim
      ) a
      where a.entity is distinct from 'deal' or private.crm_deal_visible(a.entity_id)), '[]'::jsonb);
  end if;
  if lim is null then
    return coalesce((select jsonb_agg(to_jsonb(a) || jsonb_build_object('ownerName', coalesce(private.crm_name(a.owner_id), ''), 'open', a.status <> 'Completed', 'overdue', coalesce(a.status <> 'Completed' and a.due_date < today, false),
        'reminderDue', a.status <> 'Completed' and a.reminder and a.reminder_at <= (now() at time zone 'America/New_York'),
        'parentName', case a.entity when 'lead' then (select btrim(first_name || ' ' || last_name) from public.crm_leads where id = a.entity_id) when 'contact' then (select btrim(first_name || ' ' || last_name) from public.contacts where id = a.entity_id)
          when 'account' then (select name from public.crm_accounts where id = a.entity_id) else (select name from public.crm_opportunities where id = a.entity_id) end)
      order by coalesce(a.status <> 'Completed' and a.due_date < today, false) desc, a.due_date, a.id)
      from public.crm_activities a
      where a.kind = 'task'
        and (p_status = 'all' or (p_status = 'open' and a.status <> 'Completed') or (p_status = 'done' and a.status = 'Completed' and not a.cancelled) or (p_status = 'cancelled' and a.cancelled))
        and (not demo or a.entity is distinct from 'deal' or exists (select 1 from public.deals dx where dx.id = a.entity_id and dx.is_demo))
        and (a.entity is distinct from 'deal' or private.crm_deal_visible(a.entity_id))), '[]'::jsonb);
  end if;
  <<pages>>
  loop
    got := 0;
    for rec in
      select * from public.crm_activities a
      where a.kind = 'task'
        and (p_status = 'all' or (p_status = 'open' and a.status <> 'Completed') or (p_status = 'done' and a.status = 'Completed' and not a.cancelled) or (p_status = 'cancelled' and a.cancelled))
        and (not demo or a.entity is distinct from 'deal' or exists (select 1 from public.deals dx where dx.id = a.entity_id and dx.is_demo))
        and (
          not seeking
          or (
            (not coalesce(a.status <> 'Completed' and a.due_date < today, false))::int,
            coalesce(a.due_date, date '9999-12-31'),
            a.id
          ) > (
            (not cur_overdue)::int,
            coalesce(cur_due, date '9999-12-31'),
            cur_id
          )
        )
      order by coalesce(a.status <> 'Completed' and a.due_date < today, false) desc, a.due_date, a.id
      offset step
      limit batch
    loop
      got := got + 1;
      if rec.entity is distinct from 'deal' or private.crm_deal_visible(rec.entity_id) then
        if passed >= skip_n and taken < lim then
          out := out || jsonb_build_array(to_jsonb(rec) || jsonb_build_object('ownerName', coalesce(private.crm_name(rec.owner_id), ''), 'open', rec.status <> 'Completed', 'overdue', coalesce(rec.status <> 'Completed' and rec.due_date < today, false),
            'reminderDue', rec.status <> 'Completed' and rec.reminder and rec.reminder_at <= (now() at time zone 'America/New_York'),
            'parentName', case rec.entity when 'lead' then (select btrim(first_name || ' ' || last_name) from public.crm_leads where id = rec.entity_id) when 'contact' then (select btrim(first_name || ' ' || last_name) from public.contacts where id = rec.entity_id)
              when 'account' then (select name from public.crm_accounts where id = rec.entity_id) else (select name from public.crm_opportunities where id = rec.entity_id) end));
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

alter function private.rpc_crm_follow_ups(uuid, text, boolean, integer, integer, jsonb)
  set plan_cache_mode = force_custom_plan;
alter function private.rpc_crm_follow_ups(uuid, text, boolean, integer, integer, jsonb)
  set jit = off;

create function public.crm_follow_ups(p_owner uuid default null, p_status text default 'open', p_all boolean default false, p_limit integer default null, p_offset integer default 0, p_cursor jsonb default null)
returns jsonb
language plpgsql
stable
set search_path = pg_catalog, public, extensions
as $crm_follow_ups$
begin
  return private.rpc_crm_follow_ups(p_owner, p_status, p_all, p_limit, p_offset, p_cursor);
end
$crm_follow_ups$;

revoke all on function private.rpc_crm_follow_ups(uuid, text, boolean, integer, integer, jsonb) from public, anon;
revoke all on function public.crm_follow_ups(uuid, text, boolean, integer, integer, jsonb) from public, anon;
grant execute on function private.rpc_crm_follow_ups(uuid, text, boolean, integer, integer, jsonb) to postgres, authenticated;
grant execute on function public.crm_follow_ups(uuid, text, boolean, integer, integer, jsonb) to postgres, authenticated;
do $grant_service$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.crm_follow_ups(uuid, text, boolean, integer, integer, jsonb) to service_role;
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
    where p.oid = 'public.crm_follow_ups(uuid,text,boolean,integer,integer,jsonb)'::regprocedure;
  if coalesce(definer, false) then
    raise exception 'readback: public.crm_follow_ups is security definer';
  end if;
  if position('private.rpc_crm_follow_ups' in src) = 0 then
    raise exception 'readback: the public follow-up list does not call the private one';
  end if;
  select p.prosrc into src from pg_proc p
    where p.oid = 'private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer,jsonb)'::regprocedure;
  if position('private.crm_deal_scope_all()' in src) = 0 or position('deal_sales_people' in src) = 0 then
    raise exception 'readback: the page does not choose a plan from who can see every deal';
  end if;
  if position('private.crm_deal_visible(a.entity_id)' in src) = 0 or position('private.crm_deal_visible(rec.entity_id)' in src) = 0 then
    raise exception 'readback: follow-ups lost the per-row deal check';
  end if;
  if position('offset skip_n' in src) = 0 then
    raise exception 'readback: the page does not apply the offset';
  end if;
  if to_regclass('public.crm_activities_task_due_idx') is null then
    raise exception 'readback: the task due-date index is missing';
  end if;
  if has_function_privilege('public', 'public.crm_follow_ups(uuid,text,boolean,integer,integer,jsonb)', 'execute')
     or has_function_privilege('public', 'private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer,jsonb)', 'execute') then
    raise exception 'readback: PUBLIC can execute a follow-up function';
  end if;
  if not has_function_privilege('authenticated', 'public.crm_follow_ups(uuid,text,boolean,integer,integer,jsonb)', 'execute')
     or not has_function_privilege('authenticated', 'private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer,jsonb)', 'execute') then
    raise exception 'readback: authenticated cannot execute follow-ups';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role')
     and not has_function_privilege('service_role', 'public.crm_follow_ups(uuid,text,boolean,integer,integer,jsonb)', 'execute') then
    raise exception 'readback: service_role cannot execute public.crm_follow_ups';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role')
     and has_function_privilege('service_role', 'private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer,jsonb)', 'execute') then
    raise exception 'readback: service_role can execute the private follow-up function';
  end if;
end
$readback$;

commit;
