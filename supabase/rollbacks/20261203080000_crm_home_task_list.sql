-- Puts the follow-up functions back to the live 3-argument bodies and grants.
-- crm_acts_select is not touched. It was not changed by the migration.
begin;
set local lock_timeout = '3s';

do $guard$
declare
  src text;
  pol_md5 text;
begin
  if to_regprocedure('private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer)') is null then
    raise exception 'drift: the paged follow-up function is missing';
  end if;
  select p.prosrc into src from pg_proc p
    where p.oid = 'private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer)'::regprocedure;
  if position('exit pages when taken >= lim' in src) = 0 then
    raise exception 'drift: follow-ups are not the early-stop body';
  end if;
  select md5(coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') || '|' || coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), ''))
    into pol_md5
    from pg_policy pol
    where pol.polrelid = 'public.crm_activities'::regclass and pol.polname = 'crm_acts_select';
  if pol_md5 is distinct from 'e2853799074ecea0d0334e2d5f1cca2c' then
    raise exception 'drift: crm_acts_select is not the live per-row policy (md5 %)', pol_md5;
  end if;
end
$guard$;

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
set search_path = pg_catalog, public, extensions
as $crm_follow_ups$ BEGIN RETURN private.rpc_crm_follow_ups(p_owner, p_status, p_all); END; $crm_follow_ups$;

revoke all on function private.rpc_crm_follow_ups(uuid, text, boolean) from public, anon;
revoke all on function public.crm_follow_ups(uuid, text, boolean) from public, anon;
grant execute on function private.rpc_crm_follow_ups(uuid, text, boolean) to postgres, authenticated;
grant execute on function public.crm_follow_ups(uuid, text, boolean) to postgres, authenticated;
do $grant_service$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.crm_follow_ups(uuid, text, boolean) to service_role;
  end if;
end
$grant_service$;

do $readback$
declare
  body_md5 text;
  definer boolean;
  vol "char";
  conf text;
begin
  select md5(p.prosrc), p.prosecdef, p.provolatile, coalesce(array_to_string(p.proconfig, ','), '')
    into body_md5, definer, vol, conf
    from pg_proc p where p.oid = 'private.rpc_crm_follow_ups(uuid,text,boolean)'::regprocedure;
  if body_md5 is distinct from '3e08ef070a41f336879b8dbaa7ef4035' or not coalesce(definer, false) or vol is distinct from 's' then
    raise exception 'rollback readback: private follow-ups md5 % definer %', body_md5, definer;
  end if;
  select md5(p.prosrc), p.prosecdef, p.provolatile into body_md5, definer, vol
    from pg_proc p where p.oid = 'public.crm_follow_ups(uuid,text,boolean)'::regprocedure;
  if body_md5 is distinct from 'aea7c63dbb1578ef87c19d568d5ca7cb' or coalesce(definer, false) or vol is distinct from 's' then
    raise exception 'rollback readback: public follow-ups md5 % definer %', body_md5, definer;
  end if;
  if has_function_privilege('public', 'public.crm_follow_ups(uuid,text,boolean)', 'execute')
     or has_function_privilege('public', 'private.rpc_crm_follow_ups(uuid,text,boolean)', 'execute') then
    raise exception 'rollback readback: PUBLIC can execute a follow-up function';
  end if;
  if not has_function_privilege('authenticated', 'public.crm_follow_ups(uuid,text,boolean)', 'execute')
     or not has_function_privilege('authenticated', 'private.rpc_crm_follow_ups(uuid,text,boolean)', 'execute') then
    raise exception 'rollback readback: authenticated cannot execute follow-ups';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role')
     and not has_function_privilege('service_role', 'public.crm_follow_ups(uuid,text,boolean)', 'execute') then
    raise exception 'rollback readback: service_role cannot execute public.crm_follow_ups';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role')
     and has_function_privilege('service_role', 'private.rpc_crm_follow_ups(uuid,text,boolean)', 'execute') then
    raise exception 'rollback readback: service_role can execute the private follow-up function';
  end if;
end
$readback$;

commit;
