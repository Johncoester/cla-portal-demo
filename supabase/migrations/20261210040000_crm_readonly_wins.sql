-- A Processor or Preprocessor stays read-only in the CRM even when they own the record.
-- Ownership still decides which records a Sales Person may change. It does not
-- override the read-only role. private.crm_row_guard() is not replaced, so a
-- later patch that expects its current definition (pull request 599 expects
-- md5 bf376cb3c0c3a7dba142aa9539ad774b) still sees that definition.
-- Place Order may still add a company with no owner. That insert is the one
-- already allowed for a Processor who is not a Preprocessor. They cannot edit
-- the company afterwards.
-- Not applied by this pull request. TEST only, after merge. Never production.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';
set local search_path = pg_catalog, public, extensions;

create or replace function private.crm_readonly_guard()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $fn$
begin
  -- A repeating task and the other system writes set crm.spawn. That is not a person editing.
  if coalesce(current_setting('crm.spawn', true), '') = '1' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if private.effective_uid() is null or private.crm_editor() then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  -- Place Order adds a company with no owner. A Preprocessor cannot. Editing stays refused.
  if tg_op = 'INSERT' and tg_table_name = 'crm_accounts' and new.owner_id is null
     and coalesce(private.is_processor(), false) and not coalesce(private.is_preprocessor(), false) then
    return new;
  end if;
  raise exception 'The Processor has read-only access to the CRM.' using errcode = '42501';
end
$fn$;

revoke all on function private.crm_readonly_guard() from public, anon;

do $trg$
declare t text; guard_md5 text;
begin
  if to_regprocedure('private.crm_editor()') is null then
    raise exception 'drift: private.crm_editor() is missing';
  end if;
  if to_regprocedure('private.effective_uid()') is null then
    raise exception 'drift: private.effective_uid() is missing';
  end if;
  if to_regprocedure('private.is_processor()') is null or to_regprocedure('private.is_preprocessor()') is null then
    raise exception 'drift: processor checks are missing';
  end if;
  if to_regprocedure('private.crm_row_guard()') is not null then
    guard_md5 := md5(pg_get_functiondef('private.crm_row_guard()'::regprocedure));
    perform set_config('crm.readonly_guard_md5', guard_md5, true);
  end if;
  foreach t in array array['crm_leads', 'crm_accounts', 'crm_opportunities', 'crm_activities'] loop
    if to_regclass('public.' || t) is null then
      raise exception 'drift: public.% is missing', t;
    end if;
    execute format('drop trigger if exists %I on public.%I', t || '_readonly', t);
    execute format('create trigger %I before insert or update or delete on public.%I for each row execute function private.crm_readonly_guard()', t || '_readonly', t);
  end loop;
end
$trg$;

do $contact$
declare src text; got text; n int;
  needle text := 'if private.effective_uid() is not null and coalesce(private.is_admin(), false) is not true and old.crm_owner_id is distinct from auth.uid() and';
  repl text := 'if private.effective_uid() is not null and not private.crm_editor() then raise exception ''The Processor has read-only access to the CRM.'' using errcode = ''42501''; end if; if private.effective_uid() is not null and coalesce(private.is_admin(), false) is not true and old.crm_owner_id is distinct from auth.uid() and';
begin
  if to_regprocedure('private.contacts_crm_guard()') is null then
    raise exception 'drift: private.contacts_crm_guard() is missing';
  end if;
  src := pg_get_functiondef('private.contacts_crm_guard()'::regprocedure);
  got := md5(src);
  if got is distinct from 'fe94e67c6f71a002590aea2be4892f28' then
    raise exception 'drift: private.contacts_crm_guard() md5 % (expected fe94e67c6f71a002590aea2be4892f28)', got;
  end if;
  n := (length(src) - length(replace(src, needle, ''))) / length(needle);
  if n <> 1 then raise exception 'drift: contact owner line occurs % times', n; end if;
  execute replace(src, needle, repl);
  got := md5(pg_get_functiondef('private.contacts_crm_guard()'::regprocedure));
  if got is distinct from '1c94df6e9b1c0404191925c0b22b5562' then
    raise exception 'result md5 % (expected 1c94df6e9b1c0404191925c0b22b5562)', got;
  end if;
end
$contact$;

do $same$
declare got text;
begin
  got := md5(pg_get_functiondef('private.crm_readonly_guard()'::regprocedure));
  if got is distinct from '865979c74635180f840943a63be0d986' then
    raise exception 'private.crm_readonly_guard() md5 % (expected 865979c74635180f840943a63be0d986)', got;
  end if;
  if current_setting('crm.readonly_guard_md5', true) is not null
     and current_setting('crm.readonly_guard_md5', true) <> '' then
    got := md5(pg_get_functiondef('private.crm_row_guard()'::regprocedure));
    if got is distinct from current_setting('crm.readonly_guard_md5', true) then
      raise exception 'private.crm_row_guard() changed (%)', got;
    end if;
  end if;
end
$same$;

commit;
