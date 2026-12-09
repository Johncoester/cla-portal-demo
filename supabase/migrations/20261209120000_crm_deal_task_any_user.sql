-- Deal tasks in the CRM can be assigned to any active CRM user (a sales rep, a processor,
-- a preprocessor, sales team, or an admin). Lead, client, company, and meeting owners stay
-- on the old list. A processor still cannot edit CRM records.
-- Not applied by this pull request. TEST only, after merge. Never production.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';
set local search_path = pg_catalog, public, extensions;

create or replace function private.crm_deal_task_owner(p_new uuid, p_old uuid, p_insert boolean)
returns uuid
language plpgsql
stable
security definer
set search_path = pg_catalog, public, extensions
as $fn$
begin
  -- A repeating task is written with crm.spawn set. That path skips the editor and
  -- profile checks, but a null owner is still refused. On insert, a blank owner
  -- becomes the signed-in person first, including in spawn mode.
  if p_insert and p_new is null then p_new := private.effective_uid(); end if;
  if p_new is null then raise exception 'Pick a task owner.' using errcode = 'P0001'; end if;
  if coalesce(current_setting('crm.spawn', true), '') = '1' then
    return p_new;
  end if;
  if private.effective_uid() is not null and not private.crm_editor() then
    raise exception 'The Processor has read-only access to the CRM.' using errcode = '42501';
  end if;
  if p_new is distinct from p_old and not exists (
    select 1 from public.profiles p
    where p.id = p_new and p.status = 'active'
      and (
        p.can_own_crm
        or p.role = 'Sales Person'
        or p.is_admin
        or (
          p.role in ('Processor', 'Preprocessor', 'Sales Person', 'Sales Team')
          and coalesce((
            select bool_and(r.allowed) and count(*) = 1
            from public.role_module_access r
            where r.role = p.role and r.module = 'crm'
          ), false)
        )
      )
  ) then
    raise exception 'Choose a CRM user from the list.' using errcode = 'P0001';
  end if;
  return p_new;
end
$fn$;

revoke all on function private.crm_deal_task_owner(uuid, uuid, boolean) from public, anon;

do $guard$
declare src text; got text; n int;
  needle text := 'new.owner_id := private.crm_assignee_check(new.owner_id, case when tg_op = ''UPDATE'' then old.owner_id end, tg_op = ''INSERT'');';
  repl text := 'new.owner_id := case when new.entity = ''deal'' then private.crm_deal_task_owner(new.owner_id, case when tg_op = ''UPDATE'' then old.owner_id end, tg_op = ''INSERT'') else private.crm_assignee_check(new.owner_id, case when tg_op = ''UPDATE'' then old.owner_id end, tg_op = ''INSERT'') end;';
begin
  src := pg_get_functiondef('private.crm_row_guard()'::regprocedure);
  got := md5(src);
  if got is distinct from 'bf376cb3c0c3a7dba142aa9539ad774b' then
    raise exception 'drift: private.crm_row_guard() md5 % (expected bf376cb3c0c3a7dba142aa9539ad774b)', got;
  end if;
  n := (length(src) - length(replace(src, needle, ''))) / length(needle);
  if n <> 1 then raise exception 'drift: task owner line occurs % times', n; end if;
  execute replace(src, needle, repl);
  got := md5(pg_get_functiondef('private.crm_row_guard()'::regprocedure));
  if got is distinct from '22cf28956df70454d79e800803a83afd' then
    raise exception 'result md5 % (expected 22cf28956df70454d79e800803a83afd)', got;
  end if;
end
$guard$;

commit;
