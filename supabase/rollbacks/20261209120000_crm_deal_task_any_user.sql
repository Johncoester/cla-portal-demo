-- Rollback: a deal task owner uses the same check as every other task owner again.
-- private.crm_row_guard() returns to the body from 20261204100000
-- (md5 bf376cb3c0c3a7dba142aa9539ad774b). The deal-only helper is dropped.
-- TEST only. Never production.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';
set local search_path = pg_catalog, public, extensions;

do $guard$
declare src text; got text; n int;
  needle text := 'new.owner_id := case when new.entity = ''deal'' then private.crm_deal_task_owner(new.owner_id, case when tg_op = ''UPDATE'' then old.owner_id end, tg_op = ''INSERT'') else private.crm_assignee_check(new.owner_id, case when tg_op = ''UPDATE'' then old.owner_id end, tg_op = ''INSERT'') end;';
  repl text := 'new.owner_id := private.crm_assignee_check(new.owner_id, case when tg_op = ''UPDATE'' then old.owner_id end, tg_op = ''INSERT'');';
begin
  if to_regprocedure('private.crm_deal_task_owner(uuid, uuid, boolean)') is null then
    raise exception 'drift: private.crm_deal_task_owner(uuid, uuid, boolean) is missing';
  end if;
  src := pg_get_functiondef('private.crm_row_guard()'::regprocedure);
  got := md5(src);
  if got is distinct from '22cf28956df70454d79e800803a83afd' then
    raise exception 'drift: private.crm_row_guard() md5 % (expected 22cf28956df70454d79e800803a83afd)', got;
  end if;
  if position('private.crm_deal_task_owner' in src) = 0 then
    raise exception 'drift: private.crm_row_guard() does not call the deal task owner check';
  end if;
  n := (length(src) - length(replace(src, needle, ''))) / length(needle);
  if n <> 1 then raise exception 'drift: deal task owner line occurs % times', n; end if;
  execute replace(src, needle, repl);
  got := md5(pg_get_functiondef('private.crm_row_guard()'::regprocedure));
  if got is distinct from 'bf376cb3c0c3a7dba142aa9539ad774b' then
    raise exception 'rollback: private.crm_row_guard() md5 % (expected bf376cb3c0c3a7dba142aa9539ad774b)', got;
  end if;
end
$guard$;

drop function private.crm_deal_task_owner(uuid, uuid, boolean);

commit;
