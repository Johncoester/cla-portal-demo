-- A Sales Person who owns a lead can convert it to a new client.
-- The screen already offers Convert to the owner. The database refused it.
-- private.rpc_crm_convert_lead inserted the new client without an owner, then
-- updated that row to copy the lead's CRM fields. private.contacts_crm_guard
-- runs before update. The new row's owner is still blank, so the guard raises
-- "Only the owner or an admin can change this record." An admin skips that check.
-- This file puts those fields on the insert, so the new client is not updated.
-- private.crm_need(true) still says "The Processor has read-only access to the CRM."
-- This file does not change crm_need. After that call with no edit flag, a person
-- who is not a CRM editor is refused with "You have read-only access to the CRM."
-- which is the sentence from the read-only change (PR 604).
-- It does not change private.contacts_crm_guard, private.crm_row_guard,
-- public.crm_convert_lead, or any policy.
-- After PR 604 the guards on TEST and in 20261210040000 are:
--   private.contacts_crm_guard()  5da926dee51bd8cc820250f79357bf21
--   private.crm_row_guard()       bf376cb3c0c3a7dba142aa9539ad774b
-- Read from TEST (aqcervntopidtcazcmlv) on 2026-12-10. Not applied here.
-- The lead applies this file. Do not run it on hosted TEST from a pull request.
-- Never production.
-- Rollback: supabase/rollbacks/20261210140000_crm_convert_lead_owner.sql
-- Before md5 of pg_get_functiondef on PostgreSQL 16:
--   private.rpc_crm_convert_lead(uuid, jsonb)  31455b01e2489f261659fd9d2607dd16
-- After:
--   private.rpc_crm_convert_lead(uuid, jsonb)  6f1592f4ae61cac2e794d42d28278d31

begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';
set local search_path = pg_catalog, public, extensions;

do $swap$
declare
  src text;
  got text;
  guard_contacts text;
  guard_rows text;
  wrapper text;
  n int;
  old_need text := 'perform private.crm_need();';
  new_need text := 'perform private.crm_need(); if private.effective_uid() is not null and not private.crm_editor() then raise exception ''You have read-only access to the CRM.'' using errcode = ''42501''; end if;';
  old_ins text := $i$    insert into public.contacts (first_name, last_name, email, phone, company, contact_type, created_by, account_id, crm_stage, crm_notes, crm_lead_id)
      values (l.first_name, l.last_name, lower(l.email), l.phone, coalesce((select name from public.crm_accounts where id = v_acc), l.company), l.contact_type, private.effective_uid(), v_acc, 'prospect', l.notes, l.id) returning id into v_c;
    update public.contacts set crm_owner_id = l.owner_id, relationship_status = l.status, lead_source = l.source, role_in_company = l.role_in_company, title = l.title, mobile = l.mobile,
      assistant = l.assistant, asst_phone = l.asst_phone, agent_split = l.agent_split, license_no = l.license_no, sales_volume_last_year = l.sales_volume_last_year,
      deals_closed_last_year = l.deals_closed_last_year, zillow_url = l.zillow_url, zillow_moved = l.zillow_moved, crm_street = l.crm_street, crm_city = l.crm_city, crm_state = l.crm_state, crm_zip = l.crm_zip,
      crm_county = l.crm_county, links = l.links where id = v_c;$i$;
  new_ins text := $n$    insert into public.contacts (first_name, last_name, email, phone, company, contact_type, created_by, account_id, crm_stage, crm_notes, crm_lead_id, crm_owner_id, relationship_status, lead_source, role_in_company, title, mobile, assistant, asst_phone, agent_split, license_no, sales_volume_last_year, deals_closed_last_year, zillow_url, zillow_moved, crm_street, crm_city, crm_state, crm_zip, crm_county, links)
      values (l.first_name, l.last_name, lower(l.email), l.phone, coalesce((select name from public.crm_accounts where id = v_acc), l.company), l.contact_type, private.effective_uid(), v_acc, 'prospect', l.notes, l.id, l.owner_id, l.status, l.source, l.role_in_company, l.title, l.mobile, l.assistant, l.asst_phone, l.agent_split, l.license_no, l.sales_volume_last_year, l.deals_closed_last_year, l.zillow_url, l.zillow_moved, l.crm_street, l.crm_city, l.crm_state, l.crm_zip, l.crm_county, l.links) returning id into v_c;$n$;
begin
  src := pg_get_functiondef('private.rpc_crm_convert_lead(uuid,jsonb)'::regprocedure);
  got := md5(src);
  if got is distinct from '31455b01e2489f261659fd9d2607dd16' then
    raise exception 'drift: private.rpc_crm_convert_lead md5 % (expected 31455b01e2489f261659fd9d2607dd16)', got;
  end if;
  if to_regprocedure('private.contacts_crm_guard()') is null then
    raise exception 'drift: private.contacts_crm_guard() is missing';
  end if;
  guard_contacts := md5(pg_get_functiondef('private.contacts_crm_guard()'::regprocedure));
  if guard_contacts is distinct from '5da926dee51bd8cc820250f79357bf21' then
    raise exception 'drift: private.contacts_crm_guard md5 % (expected 5da926dee51bd8cc820250f79357bf21)', guard_contacts;
  end if;
  if to_regprocedure('private.crm_row_guard()') is null then
    raise exception 'drift: private.crm_row_guard() is missing';
  end if;
  guard_rows := md5(pg_get_functiondef('private.crm_row_guard()'::regprocedure));
  if guard_rows is distinct from 'bf376cb3c0c3a7dba142aa9539ad774b' then
    raise exception 'drift: private.crm_row_guard md5 % (expected bf376cb3c0c3a7dba142aa9539ad774b)', guard_rows;
  end if;
  if to_regprocedure('public.crm_convert_lead(uuid,jsonb)') is not null then
    wrapper := md5(pg_get_functiondef('public.crm_convert_lead(uuid,jsonb)'::regprocedure));
  end if;
  n := (length(src) - length(replace(src, old_need, ''))) / nullif(length(old_need), 0);
  if coalesce(n, 0) <> 1 then
    raise exception 'drift: crm_need() occurs % times', n;
  end if;
  n := (length(src) - length(replace(src, old_ins, ''))) / nullif(length(old_ins), 0);
  if coalesce(n, 0) <> 1 then
    raise exception 'drift: the new-client insert and update occurs % times', n;
  end if;
  src := replace(src, old_need, new_need);
  src := replace(src, old_ins, new_ins);
  execute src;

  src := pg_get_functiondef('private.rpc_crm_convert_lead(uuid,jsonb)'::regprocedure);
  got := md5(src);
  if got is distinct from '6f1592f4ae61cac2e794d42d28278d31' then
    raise exception 'result md5 private.rpc_crm_convert_lead % (expected 6f1592f4ae61cac2e794d42d28278d31)', got;
  end if;
  if position('You have read-only access to the CRM.' in src) = 0 then
    raise exception 'readback: convert does not refuse a read-only role';
  end if;
  if position('perform private.crm_need(true)' in src) > 0 then
    raise exception 'readback: convert still uses the Processor-specific crm_need message';
  end if;
  if position('The Processor has read-only access to the CRM.' in src) > 0 then
    raise exception 'readback: convert still names the Processor';
  end if;
  if position('update public.contacts set crm_owner_id = l.owner_id' in src) > 0 then
    raise exception 'readback: convert still updates a new client after inserting it';
  end if;
  if position('crm_owner_id, relationship_status, lead_source' in src) = 0 then
    raise exception 'readback: the new client insert does not set the owner';
  end if;
  if guard_contacts is not null then
    if md5(pg_get_functiondef('private.contacts_crm_guard()'::regprocedure)) is distinct from guard_contacts then
      raise exception 'this file changed private.contacts_crm_guard';
    end if;
  end if;
  if guard_rows is not null then
    if md5(pg_get_functiondef('private.crm_row_guard()'::regprocedure)) is distinct from guard_rows then
      raise exception 'this file changed private.crm_row_guard';
    end if;
  end if;
  if wrapper is not null then
    if md5(pg_get_functiondef('public.crm_convert_lead(uuid,jsonb)'::regprocedure)) is distinct from wrapper then
      raise exception 'this file changed public.crm_convert_lead';
    end if;
  end if;
end
$swap$;

commit;
