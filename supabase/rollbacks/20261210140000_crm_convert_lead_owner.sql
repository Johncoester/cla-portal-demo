-- Rollback for the Sales Person lead convert fix.
-- Puts back the insert-then-update and the crm_need() call with no read-only sentence.
-- Refuses unless the function is the body this change installed.
-- Does not change the post-604 guards:
--   private.contacts_crm_guard()  5da926dee51bd8cc820250f79357bf21
--   private.crm_row_guard()       bf376cb3c0c3a7dba142aa9539ad774b
--   private.rpc_crm_convert_lead(uuid, jsonb) before rollback  6f1592f4ae61cac2e794d42d28278d31
--   private.rpc_crm_convert_lead(uuid, jsonb) after rollback   31455b01e2489f261659fd9d2607dd16
-- Does not change private.contacts_crm_guard, private.crm_row_guard, or policies.
-- TEST only. Never production.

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
  n int;
  new_need text := 'perform private.crm_need(); if private.effective_uid() is not null and not private.crm_editor() then raise exception ''You have read-only access to the CRM.'' using errcode = ''42501''; end if;';
  old_need text := 'perform private.crm_need();';
  new_ins text := $n$    insert into public.contacts (first_name, last_name, email, phone, company, contact_type, created_by, account_id, crm_stage, crm_notes, crm_lead_id, crm_owner_id, relationship_status, lead_source, role_in_company, title, mobile, assistant, asst_phone, agent_split, license_no, sales_volume_last_year, deals_closed_last_year, zillow_url, zillow_moved, crm_street, crm_city, crm_state, crm_zip, crm_county, links)
      values (l.first_name, l.last_name, lower(l.email), l.phone, coalesce((select name from public.crm_accounts where id = v_acc), l.company), l.contact_type, private.effective_uid(), v_acc, 'prospect', l.notes, l.id, l.owner_id, l.status, l.source, l.role_in_company, l.title, l.mobile, l.assistant, l.asst_phone, l.agent_split, l.license_no, l.sales_volume_last_year, l.deals_closed_last_year, l.zillow_url, l.zillow_moved, l.crm_street, l.crm_city, l.crm_state, l.crm_zip, l.crm_county, l.links) returning id into v_c;$n$;
  old_ins text := $i$    insert into public.contacts (first_name, last_name, email, phone, company, contact_type, created_by, account_id, crm_stage, crm_notes, crm_lead_id)
      values (l.first_name, l.last_name, lower(l.email), l.phone, coalesce((select name from public.crm_accounts where id = v_acc), l.company), l.contact_type, private.effective_uid(), v_acc, 'prospect', l.notes, l.id) returning id into v_c;
    update public.contacts set crm_owner_id = l.owner_id, relationship_status = l.status, lead_source = l.source, role_in_company = l.role_in_company, title = l.title, mobile = l.mobile,
      assistant = l.assistant, asst_phone = l.asst_phone, agent_split = l.agent_split, license_no = l.license_no, sales_volume_last_year = l.sales_volume_last_year,
      deals_closed_last_year = l.deals_closed_last_year, zillow_url = l.zillow_url, zillow_moved = l.zillow_moved, crm_street = l.crm_street, crm_city = l.crm_city, crm_state = l.crm_state, crm_zip = l.crm_zip,
      crm_county = l.crm_county, links = l.links where id = v_c;$i$;
begin
  src := pg_get_functiondef('private.rpc_crm_convert_lead(uuid,jsonb)'::regprocedure);
  got := md5(src);
  if got is distinct from '6f1592f4ae61cac2e794d42d28278d31' then
    raise exception 'rollback refused: private.rpc_crm_convert_lead is not the fixed body (md5 %)', got;
  end if;
  if to_regprocedure('private.contacts_crm_guard()') is null then
    raise exception 'rollback refused: private.contacts_crm_guard() is missing';
  end if;
  guard_contacts := md5(pg_get_functiondef('private.contacts_crm_guard()'::regprocedure));
  if guard_contacts is distinct from '5da926dee51bd8cc820250f79357bf21' then
    raise exception 'rollback refused: private.contacts_crm_guard md5 % (expected 5da926dee51bd8cc820250f79357bf21)', guard_contacts;
  end if;
  if to_regprocedure('private.crm_row_guard()') is null then
    raise exception 'rollback refused: private.crm_row_guard() is missing';
  end if;
  guard_rows := md5(pg_get_functiondef('private.crm_row_guard()'::regprocedure));
  if guard_rows is distinct from 'bf376cb3c0c3a7dba142aa9539ad774b' then
    raise exception 'rollback refused: private.crm_row_guard md5 % (expected bf376cb3c0c3a7dba142aa9539ad774b)', guard_rows;
  end if;
  n := (length(src) - length(replace(src, new_need, ''))) / nullif(length(new_need), 0);
  if coalesce(n, 0) <> 1 then
    raise exception 'rollback refused: the read-only sentence occurs % times', n;
  end if;
  n := (length(src) - length(replace(src, new_ins, ''))) / nullif(length(new_ins), 0);
  if coalesce(n, 0) <> 1 then
    raise exception 'rollback refused: the new-client insert occurs % times', n;
  end if;
  src := replace(src, new_need, old_need);
  src := replace(src, new_ins, old_ins);
  execute src;

  src := pg_get_functiondef('private.rpc_crm_convert_lead(uuid,jsonb)'::regprocedure);
  got := md5(src);
  if got is distinct from '31455b01e2489f261659fd9d2607dd16' then
    raise exception 'rollback result md5 % (expected 31455b01e2489f261659fd9d2607dd16)', got;
  end if;
  if position('update public.contacts set crm_owner_id = l.owner_id' in src) = 0 then
    raise exception 'rollback readback: the new-client update was not restored';
  end if;
  if position('You have read-only access to the CRM.' in src) > 0 then
    raise exception 'rollback readback: the read-only sentence is still in convert';
  end if;
  if guard_contacts is not null then
    if md5(pg_get_functiondef('private.contacts_crm_guard()'::regprocedure)) is distinct from guard_contacts then
      raise exception 'rollback changed private.contacts_crm_guard';
    end if;
  end if;
  if guard_rows is not null then
    if md5(pg_get_functiondef('private.crm_row_guard()'::regprocedure)) is distinct from guard_rows then
      raise exception 'rollback changed private.crm_row_guard';
    end if;
  end if;
end
$swap$;

commit;
