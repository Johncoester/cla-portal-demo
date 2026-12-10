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
  needle text := 'if private.effective_uid() is not null and not private.crm_editor() then raise exception ''You have read-only access to the CRM.'' using errcode = ''42501''; end if; if private.effective_uid() is not null and coalesce(private.is_admin(), false) is not true and old.crm_owner_id is distinct from auth.uid() and';
  repl text := 'if private.effective_uid() is not null and coalesce(private.is_admin(), false) is not true and old.crm_owner_id is distinct from auth.uid() and';
begin
  if to_regprocedure('private.crm_readonly_guard()') is null then
    raise exception 'drift: private.crm_readonly_guard() is missing';
  end if;
  got := md5(pg_get_functiondef('private.crm_readonly_guard()'::regprocedure));
  if got is distinct from '5ff5a73600ac7051c2f686590cc402b1' then
    raise exception 'drift: private.crm_readonly_guard() md5 % (expected 5ff5a73600ac7051c2f686590cc402b1)', got;
  end if;
  if to_regprocedure('private.crm_row_guard()') is not null then
    guard_before := md5(pg_get_functiondef('private.crm_row_guard()'::regprocedure));
    perform set_config('crm.readonly_guard_md5', guard_before, true);
  end if;
  src := pg_get_functiondef('private.contacts_crm_guard()'::regprocedure);
  got := md5(src);
  if got is distinct from '5da926dee51bd8cc820250f79357bf21' then
    raise exception 'drift: private.contacts_crm_guard() md5 % (expected 5da926dee51bd8cc820250f79357bf21)', got;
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

do $pol$
declare q text; c text; portal_q text; portal_c text;
  before_q text := '(( SELECT private.crm_user() AS crm_user) AND (crm_stage IS NOT NULL) AND ((profile_id IS NULL) OR (NOT (profile_id = ANY (( SELECT private.crm_staff_profile_ids() AS crm_staff_profile_ids)::uuid[])))) AND (( SELECT private.is_admin() AS is_admin) OR (crm_owner_id = ( SELECT auth.uid() AS uid))))';
  before_c text := '(( SELECT private.crm_user() AS crm_user) AND (crm_stage IS NOT NULL) AND ((profile_id IS NULL) OR (NOT (profile_id = ANY (( SELECT private.crm_staff_profile_ids() AS crm_staff_profile_ids)::uuid[])))))';
  portal text := '((private.me_role() <> ''Preprocessor''::text) AND private.is_processor())';
begin
  select qual, with_check into q, c from pg_policies
   where schemaname = 'public' and tablename = 'contacts' and policyname = 'crm_clients_change';
  if q is null or position('crm_editor' in q) = 0 or position('crm_editor' in c) = 0 then
    raise exception 'drift: crm_clients_change is not the read-only policy qual=% check=%', q, c;
  end if;
  drop policy crm_clients_change on public.contacts;
  create policy crm_clients_change on public.contacts
    for update to authenticated
    using (
      (select private.crm_user())
      and crm_stage is not null
      and (profile_id is null or not (profile_id = any (((select private.crm_staff_profile_ids()))::uuid[])))
      and ((select private.is_admin()) or crm_owner_id = (select auth.uid()))
    )
    with check (
      (select private.crm_user())
      and crm_stage is not null
      and (profile_id is null or not (profile_id = any (((select private.crm_staff_profile_ids()))::uuid[])))
    );
  select qual, with_check into q, c from pg_policies
   where schemaname = 'public' and tablename = 'contacts' and policyname = 'crm_clients_change';
  if q is distinct from before_q or c is distinct from before_c then
    raise exception 'rollback: crm_clients_change qual=% check=%', q, c;
  end if;
  select qual, with_check into portal_q, portal_c from pg_policies
   where schemaname = 'public' and tablename = 'contacts' and policyname = 'contacts_update';
  if portal_q is distinct from portal or portal_c is distinct from portal then
    raise exception 'rollback changed contacts_update qual=% check=%', portal_q, portal_c;
  end if;
end
$pol$;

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
