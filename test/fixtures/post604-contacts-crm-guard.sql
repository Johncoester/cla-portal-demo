CREATE OR REPLACE FUNCTION private.contacts_crm_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
begin
  if (new.crm_owner_id, new.account_id, new.crm_stage, new.last_contacted_on, new.tags, new.crm_notes, new.crm_lead_id, new.crm_archived_at, new.role_in_company, new.title, new.mobile, new.assistant,
      new.asst_phone, new.agent_split, new.license_no, new.sales_volume_last_year, new.deals_closed_last_year, new.zillow_url, new.crm_street, new.crm_city, new.crm_state, new.crm_zip, new.crm_county,
      new.links, new.lead_source, new.relationship_status, new.custom)
     is distinct from (old.crm_owner_id, old.account_id, old.crm_stage, old.last_contacted_on, old.tags, old.crm_notes, old.crm_lead_id, old.crm_archived_at, old.role_in_company, old.title, old.mobile, old.assistant,
      old.asst_phone, old.agent_split, old.license_no, old.sales_volume_last_year, old.deals_closed_last_year, old.zillow_url, old.crm_street, old.crm_city, old.crm_state, old.crm_zip, old.crm_county,
      old.links, old.lead_source, old.relationship_status, old.custom) then
    if private.effective_uid() is not null and not private.crm_editor() then raise exception 'You have read-only access to the CRM.' using errcode = '42501'; end if; if private.effective_uid() is not null and coalesce(private.is_admin(), false) is not true and old.crm_owner_id is distinct from auth.uid() and (new.crm_owner_id is distinct from old.crm_owner_id or new.account_id is distinct from old.account_id or new.crm_stage is distinct from old.crm_stage or new.tags is distinct from old.tags or new.crm_notes is distinct from old.crm_notes or new.crm_lead_id is distinct from old.crm_lead_id or new.crm_archived_at is distinct from old.crm_archived_at or new.role_in_company is distinct from old.role_in_company or new.title is distinct from old.title or new.mobile is distinct from old.mobile or new.assistant is distinct from old.assistant or new.asst_phone is distinct from old.asst_phone or new.agent_split is distinct from old.agent_split or new.license_no is distinct from old.license_no or new.sales_volume_last_year is distinct from old.sales_volume_last_year or new.deals_closed_last_year is distinct from old.deals_closed_last_year or new.zillow_url is distinct from old.zillow_url or new.crm_street is distinct from old.crm_street or new.crm_city is distinct from old.crm_city or new.crm_state is distinct from old.crm_state or new.crm_zip is distinct from old.crm_zip or new.crm_county is distinct from old.crm_county or new.links is distinct from old.links or new.lead_source is distinct from old.lead_source or new.relationship_status is distinct from old.relationship_status or new.custom is distinct from old.custom) then raise exception 'Only the owner or an admin can change this record.' using errcode = '42501'; end if;
    if new.crm_owner_id is distinct from old.crm_owner_id then new.crm_owner_id := private.crm_owner_check(new.crm_owner_id, old.crm_owner_id, false); end if;
    if new.last_contacted_on > private.office_today() then raise exception 'Last contacted cannot be in the future.' using errcode = 'P0001'; end if;
    if private.effective_uid() is not null and old.relationship_status is not null then   -- a CRM client keeps the required fields (CRM Settings)
      if new.relationship_status is null and private.crm_required('relationshipStatus') then raise exception 'Relationship Status is required.' using errcode = 'P0001'; end if;
      if new.role_in_company = '' and old.role_in_company <> '' and private.crm_required('roleInCompany') then raise exception 'Role in Company is required.' using errcode = 'P0001'; end if;
      if new.crm_state = '' and old.crm_state <> '' and private.crm_required('state') then raise exception 'State is required.' using errcode = 'P0001'; end if; end if;
  end if;
  return new; end $function$
;
