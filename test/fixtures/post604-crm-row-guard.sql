CREATE OR REPLACE FUNCTION private.crm_row_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare p text; v_type text; v_id uuid;
begin
  if tg_op = 'DELETE' then raise exception 'CRM records are never deleted; archive them instead.' using errcode = 'P0001'; end if;
  if private.effective_uid() is not null then if tg_table_name in ('crm_leads', 'crm_accounts', 'crm_opportunities', 'crm_activities') then if tg_op = 'UPDATE' and coalesce(private.is_admin(), false) is not true and old.owner_id is distinct from auth.uid() then raise exception 'Only the owner or an admin can change this record.' using errcode = '42501'; end if; if tg_op = 'INSERT' and tg_table_name = 'crm_activities' then if coalesce(new.system, false) is not true and coalesce(private.is_admin(), false) is not true and not private.crm_editor() and new.owner_id is not null and new.owner_id is distinct from auth.uid() then raise exception 'Only the owner or an admin can change this record.' using errcode = '42501'; end if; end if; if tg_op = 'INSERT' and tg_table_name <> 'crm_activities' and coalesce(private.is_admin(), false) is not true and not private.crm_editor() and new.owner_id is not null and new.owner_id is distinct from auth.uid() then raise exception 'Only the owner or an admin can change this record.' using errcode = '42501'; end if; elsif not private.crm_editor() then raise exception 'You cannot change CRM records.' using errcode = '42501'; end if; end if;
  if tg_table_name = 'crm_attachments' then
    if tg_op = 'UPDATE' then raise exception 'Attachments are kept as uploaded; they cannot be changed or deleted.' using errcode = 'P0001'; end if;
    new.uploaded_by := coalesce(private.effective_uid(), new.uploaded_by); new.created_at := now(); return new; end if;
  if tg_table_name = 'crm_activities' then
    if tg_op = 'UPDATE' then
      if old.system then raise exception 'This entry was written by the CRM and cannot be changed.' using errcode = 'P0001'; end if;
      if (new.entity, new.entity_id, new.kind) is distinct from (old.entity, old.entity_id, old.kind) then raise exception 'An activity cannot move to another record.' using errcode = 'P0001'; end if;
      new.modified_by := coalesce(private.effective_uid(), new.modified_by); new.modified_at := now(); end if;
    if tg_op = 'INSERT' then new.modified_by := coalesce(private.effective_uid(), new.created_by); new.modified_at := now(); end if;
    if new.kind = 'task' then
      if new.status = 'open' or (tg_op = 'INSERT' and new.status = 'done') then new.status := 'Not Started';
      elsif new.status = 'done' then new.status := 'Completed'; new.cancelled := false;
      elsif new.status = 'cancelled' then new.status := 'Completed'; new.cancelled := true; end if;
      if new.status <> 'Completed' then new.cancelled := false; end if;
      new.owner_id := private.crm_assignee_check(new.owner_id, case when tg_op = 'UPDATE' then old.owner_id end, tg_op = 'INSERT');
      new.closed_at := case when new.status = 'Completed' then coalesce(case when tg_op = 'UPDATE' and old.status = 'Completed' then old.closed_at end, now()) end;
      new.done_at := new.closed_at;
      if not new.reminder then new.reminder_at := null; end if;
      if new.repeat_every = '' then new.repeat_until := null; end if;
    elsif new.kind = 'meeting' and (tg_op = 'INSERT' or (new.starts_at, new.ends_at, new.meeting_type, new.host_id, new.participants, new.all_day) is distinct from (old.starts_at, old.ends_at, old.meeting_type, old.host_id, old.participants, old.all_day)) then
      if new.starts_at is null then raise exception 'From is required.' using errcode = 'P0001'; end if;
      if new.all_day then new.starts_at := date_trunc('day', new.starts_at); new.ends_at := date_trunc('day', coalesce(new.ends_at, new.starts_at)); end if;
      if new.ends_at is null then raise exception 'To is required.' using errcode = 'P0001'; end if;
      if new.ends_at < new.starts_at then raise exception '"To" must be after "From".' using errcode = 'P0001'; end if;
      if new.meeting_type = '' then raise exception 'Type is required.' using errcode = 'P0001'; end if;
      new.host_id := private.crm_assignee_check(new.host_id, case when tg_op = 'UPDATE' then old.host_id end, tg_op = 'INSERT', 'host');
      new.owner_id := new.host_id; new.occurred_on := new.starts_at::date; new.status := 'done';
      select coalesce(array_agg(distinct x), '{}') into new.participants from unnest(new.participants) x;
      foreach p in array new.participants loop
        if p !~ '^(lead|contact|user):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'Participants can be leads, clients or CLA users.' using errcode = '23514'; end if;
        v_type := split_part(p, ':', 1); v_id := split_part(p, ':', 2)::uuid;
        if v_type = 'user' then
          if not exists (select 1 from public.profiles where id = v_id and status = 'active' and role <> 'Outside user') then raise exception 'Participants can be leads, clients or CLA users.' using errcode = 'P0001'; end if;
        elsif private.effective_uid() is not null and not private.crm_entity_visible(v_type, v_id) then raise exception 'Participant not found.' using errcode = 'P0002'; end if;
      end loop;
    elsif new.kind <> 'meeting' then
      new.owner_id := coalesce(new.owner_id, private.effective_uid()); new.occurred_on := coalesce(new.occurred_on, private.office_today());
      if new.occurred_on > private.office_today() then raise exception 'The date cannot be in the future.' using errcode = 'P0001'; end if; end if;
    if tg_op = 'INSERT' then new.created_by := coalesce(private.effective_uid(), new.created_by); end if;
    return new; end if;
  new.owner_id := private.crm_owner_check(new.owner_id, case when tg_op = 'UPDATE' then old.owner_id end, tg_op = 'INSERT');
  if tg_op = 'INSERT' then new.created_by := coalesce(private.effective_uid(), new.created_by); else new.modified_by := coalesce(private.effective_uid(), new.modified_by); new.modified_at := now(); end if;
  if tg_table_name = 'crm_leads' then
    if new.email <> '' and (tg_op = 'INSERT' or lower(new.email) <> lower(old.email)) and exists (select 1 from public.contacts c where lower(c.email) = lower(new.email)) then
      raise exception 'This person is already a client (one person per email).' using errcode = '23505'; end if;
    if tg_op = 'UPDATE' then if old.converted_at is not null and private.effective_uid() is not null and new.archived_at is not distinct from old.archived_at then
      raise exception 'This lead was converted; edit the client instead.' using errcode = 'P0001'; end if; end if;
    -- Last Name always; Role in Company / State unless an Admin un-required them (CRM Settings)
    if tg_op = 'INSERT' or new.last_name <> old.last_name then if btrim(new.last_name) = '' then raise exception 'Last Name is required.' using errcode = 'P0001'; end if; end if;
    if tg_op = 'INSERT' or new.role_in_company <> old.role_in_company then if new.role_in_company = '' and private.crm_required('roleInCompany') then raise exception 'Role in Company is required.' using errcode = 'P0001'; end if; end if;
    if tg_op = 'INSERT' or new.crm_state <> old.crm_state then if new.crm_state = '' and private.crm_required('state') then raise exception 'State is required.' using errcode = 'P0001'; end if; end if;
    if tg_op = 'INSERT' then if new.status = 'Converted/Current Client' and new.converted_at is null then raise exception 'A new lead cannot start as Converted/Current Client.' using errcode = 'P0001'; end if; end if;
  end if;
  return new; end $function$
;
