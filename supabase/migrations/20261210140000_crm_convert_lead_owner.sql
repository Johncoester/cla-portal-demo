-- A Sales Person who owns a lead can convert it to a new client.
-- The screen already offers Convert to the owner. The database refused it.
-- private.rpc_crm_convert_lead inserted the new client without an owner, then
-- updated that row to copy the lead's CRM fields. private.contacts_crm_guard
-- runs before update. The new row's owner is still blank, so the guard raises
-- "Only the owner or an admin can change this record." An admin skips that check.
-- This file puts those fields on the insert, so the new client is not updated.
-- It also asks for CRM edit access again (crm_need(true)), so a Processor or
-- Preprocessor is still refused, including one who owns the lead.
-- It does not change private.contacts_crm_guard, private.crm_row_guard,
-- public.crm_convert_lead, or any policy.
-- Read from TEST (aqcervntopidtcazcmlv) on 2026-12-10. Not applied here.
-- The lead applies this file. Do not run it on hosted TEST from a pull request.
-- Never production.
-- Rollback: supabase/rollbacks/20261210140000_crm_convert_lead_owner.sql
-- Before md5 of pg_get_functiondef on PostgreSQL 16:
--   private.rpc_crm_convert_lead(uuid, jsonb)  31455b01e2489f261659fd9d2607dd16
-- After:
--   private.rpc_crm_convert_lead(uuid, jsonb)  3ddaf14fbee734ee99823fe93079ac2b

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
  new_need text := 'perform private.crm_need(true);';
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
  if to_regprocedure('private.contacts_crm_guard()') is not null then
    guard_contacts := md5(pg_get_functiondef('private.contacts_crm_guard()'::regprocedure));
  end if;
  if to_regprocedure('private.crm_row_guard()') is not null then
    guard_rows := md5(pg_get_functiondef('private.crm_row_guard()'::regprocedure));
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
  if got is distinct from '3ddaf14fbee734ee99823fe93079ac2b' then
    raise exception 'result md5 private.rpc_crm_convert_lead % (expected 3ddaf14fbee734ee99823fe93079ac2b)', got;
  end if;
  if position('perform private.crm_need(true);' in src) = 0 then
    raise exception 'readback: convert does not require CRM edit access';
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
