-- Rollback: a Processor or Preprocessor who owns a CRM record is treated as the owner again.
-- private.contacts_crm_guard() returns to md5 fe94e67c6f71a002590aea2be4892f28.
-- private.crm_row_guard() is not changed.
-- TEST only. Never production.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';
set local search_path = pg_catalog, public, extensions;

do $contact$
declare src text; got text; n int; guard_before text;
  needle text := 'if private.effective_uid() is not null and not private.crm_editor() then raise exception ''The Processor has read-only access to the CRM.'' using errcode = ''42501''; end if; if private.effective_uid() is not null and coalesce(private.is_admin(), false) is not true and old.crm_owner_id is distinct from auth.uid() and';
  repl text := 'if private.effective_uid() is not null and coalesce(private.is_admin(), false) is not true and old.crm_owner_id is distinct from auth.uid() and';
begin
  if to_regprocedure('private.crm_readonly_guard()') is null then
    raise exception 'drift: private.crm_readonly_guard() is missing';
  end if;
  got := md5(pg_get_functiondef('private.crm_readonly_guard()'::regprocedure));
  if got is distinct from '865979c74635180f840943a63be0d986' then
    raise exception 'drift: private.crm_readonly_guard() md5 % (expected 865979c74635180f840943a63be0d986)', got;
  end if;
  if to_regprocedure('private.crm_row_guard()') is not null then
    guard_before := md5(pg_get_functiondef('private.crm_row_guard()'::regprocedure));
    perform set_config('crm.readonly_guard_md5', guard_before, true);
  end if;
  src := pg_get_functiondef('private.contacts_crm_guard()'::regprocedure);
  got := md5(src);
  if got is distinct from '1c94df6e9b1c0404191925c0b22b5562' then
    raise exception 'drift: private.contacts_crm_guard() md5 % (expected 1c94df6e9b1c0404191925c0b22b5562)', got;
  end if;
  n := (length(src) - length(replace(src, needle, ''))) / length(needle);
  if n <> 1 then raise exception 'drift: read-only line occurs % times', n; end if;
  execute replace(src, needle, repl);
  got := md5(pg_get_functiondef('private.contacts_crm_guard()'::regprocedure));
  if got is distinct from 'fe94e67c6f71a002590aea2be4892f28' then
    raise exception 'rollback: private.contacts_crm_guard() md5 % (expected fe94e67c6f71a002590aea2be4892f28)', got;
  end if;
end
$contact$;

do $trg$
declare t text; got text;
begin
  foreach t in array array['crm_leads', 'crm_accounts', 'crm_opportunities', 'crm_activities'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_readonly', t);
  end loop;
  drop function private.crm_readonly_guard();
  if current_setting('crm.readonly_guard_md5', true) is not null
     and current_setting('crm.readonly_guard_md5', true) <> '' then
    got := md5(pg_get_functiondef('private.crm_row_guard()'::regprocedure));
    if got is distinct from current_setting('crm.readonly_guard_md5', true) then
      raise exception 'rollback changed private.crm_row_guard() (%)', got;
    end if;
  end if;
end
$trg$;

commit;
