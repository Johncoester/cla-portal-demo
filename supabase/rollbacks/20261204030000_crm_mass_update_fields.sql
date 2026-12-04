-- Puts mass update back to the live field list (notes and the short set).
-- TEST only. Never production.
begin;
set local lock_timeout = '3s';
do $guard$
declare src text;
begin
  select pg_get_functiondef('public.crm_mass_update(text,jsonb,text,text,uuid[])'::regprocedure) into src;
  if position('relationship_status' in src) = 0 or position('lender_name' in src) = 0 then
    raise exception 'rollback refused: mass update is not the revised field list';
  end if;
  if position('closing_date' in src) > 0 then
    raise exception 'rollback refused: mass update still writes an order field';
  end if;
end
$guard$;
create or replace function public.crm_mass_update(p_module text, p_filter jsonb, p_field text, p_value text, p_ids uuid[] default null)
returns jsonb
language plpgsql
volatile
set search_path = pg_catalog, public, extensions
as $$
declare
  m text := case lower(btrim(coalesce(p_module, '')))
    when 'leads' then 'lead' when 'contacts' then 'contact' when 'clients' then 'contact'
    when 'accounts' then 'account' when 'companies' then 'account'
    when 'opportunities' then 'opportunity' when 'deals' then 'deal' else lower(btrim(coalesce(p_module, ''))) end;
  field text := btrim(coalesce(p_field, ''));
  val text := btrim(coalesce(p_value, ''));
  author text;
  stamp text;
  n int;
  matched int := 0;
  skipped int := 0;
  v_admin boolean := false;
  v_uid uuid;
begin
  if auth.uid() is null then raise exception 'Sign in required.' using errcode = '42501'; end if;
  if val = '' then raise exception 'Enter the new value.' using errcode = '22023'; end if;
  if m = 'lead' and field not in ('notes', 'relationshipStatus', 'leadSource') then raise exception 'That field cannot be changed for every selected record.' using errcode = '22023'; end if;
  if m = 'contact' and field <> 'notes' then raise exception 'That field cannot be changed for every selected record.' using errcode = '22023'; end if;
  if m = 'account' and field not in ('notes', 'kind') then raise exception 'That field cannot be changed for every selected record.' using errcode = '22023'; end if;
  if m = 'opportunity' and field not in ('notes', 'stage') then raise exception 'That field cannot be changed for every selected record.' using errcode = '22023'; end if;
  if m = 'deal' and field <> 'notes' then raise exception 'That field cannot be changed for every selected record.' using errcode = '22023'; end if;
  if p_ids is not null and cardinality(p_ids) > 100 then raise exception 'Select at most one page of records.' using errcode = '22023'; end if;
  if m = 'deal' and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('Processor', 'Preprocessor')) then
    raise exception 'The Processor has read-only access to the CRM.' using errcode = '42501';
  end if;
  select coalesce(p.is_admin, false) into v_admin
    from public.profiles p where p.id = auth.uid() and p.status = 'active';
  v_admin := coalesce(v_admin, false);
  v_uid := auth.uid();
  if field = 'notes' then
    select case
      when btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')) <> ''
        then btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, ''))
      else coalesce(nullif(btrim(p.email), ''), 'CLA Title')
    end into author
    from public.profiles p where p.id = auth.uid();
    stamp := to_char(timezone('America/New_York', clock_timestamp()), 'FMMon FMDD, YYYY') || ' — ' || coalesce(author, 'CLA Title');
  end if;
  if m = 'lead' and field = 'notes' then
    select count(*) into matched from public.crm_leads where case when p_ids is null then id in (select public.crm_match_ids(m, coalesce(p_filter, '{}'::jsonb))) else id = any(p_ids) end;
    update public.crm_leads set notes = case when btrim(coalesce(notes, '')) = '' then stamp || E'\n' || val else btrim(notes) || E'\n\n---\n' || stamp || E'\n' || val end, modified_at = now()
    where case when p_ids is null then id in (select public.crm_match_ids(m, coalesce(p_filter, '{}'::jsonb))) else id = any(p_ids) end
      and (v_admin or owner_id = v_uid);
  elsif m = 'lead' and field = 'relationshipStatus' then
    select count(*) into matched from public.crm_leads where case when p_ids is null then id in (select public.crm_match_ids(m, coalesce(p_filter, '{}'::jsonb))) else id = any(p_ids) end;
    update public.crm_leads set status = val, modified_at = now() where case when p_ids is null then id in (select public.crm_match_ids(m, coalesce(p_filter, '{}'::jsonb))) else id = any(p_ids) end and (v_admin or owner_id = v_uid);
  elsif m = 'lead' and field = 'leadSource' then
    select count(*) into matched from public.crm_leads where case when p_ids is null then id in (select public.crm_match_ids(m, coalesce(p_filter, '{}'::jsonb))) else id = any(p_ids) end;
    update public.crm_leads set source = val, modified_at = now() where case when p_ids is null then id in (select public.crm_match_ids(m, coalesce(p_filter, '{}'::jsonb))) else id = any(p_ids) end and (v_admin or owner_id = v_uid);
  elsif m = 'contact' then
    select count(*) into matched from public.contacts where case when p_ids is null then id in (select public.crm_match_ids(m, coalesce(p_filter, '{}'::jsonb))) else id = any(p_ids) end;
    update public.contacts set crm_notes = case when btrim(coalesce(crm_notes, '')) = '' then stamp || E'\n' || val else btrim(crm_notes) || E'\n\n---\n' || stamp || E'\n' || val end, modified_at = now(), modified_by = auth.uid()
    where case when p_ids is null then id in (select public.crm_match_ids(m, coalesce(p_filter, '{}'::jsonb))) else id = any(p_ids) end
      and (v_admin or crm_owner_id = v_uid);
  elsif m = 'account' and field = 'notes' then
    select count(*) into matched from public.crm_accounts where case when p_ids is null then id in (select public.crm_match_ids(m, coalesce(p_filter, '{}'::jsonb))) else id = any(p_ids) end;
    update public.crm_accounts set notes = case when btrim(coalesce(notes, '')) = '' then stamp || E'\n' || val else btrim(notes) || E'\n\n---\n' || stamp || E'\n' || val end, modified_at = now()
    where case when p_ids is null then id in (select public.crm_match_ids(m, coalesce(p_filter, '{}'::jsonb))) else id = any(p_ids) end
      and (v_admin or owner_id = v_uid);
  elsif m = 'account' and field = 'kind' then
    select count(*) into matched from public.crm_accounts where case when p_ids is null then id in (select public.crm_match_ids(m, coalesce(p_filter, '{}'::jsonb))) else id = any(p_ids) end;
    update public.crm_accounts set kind = val, modified_at = now() where case when p_ids is null then id in (select public.crm_match_ids(m, coalesce(p_filter, '{}'::jsonb))) else id = any(p_ids) end and (v_admin or owner_id = v_uid);
  elsif m = 'opportunity' and field = 'notes' then
    select count(*) into matched from public.crm_opportunities where case when p_ids is null then id in (select public.crm_match_ids(m, coalesce(p_filter, '{}'::jsonb))) else id = any(p_ids) end;
    update public.crm_opportunities set notes = case when btrim(coalesce(notes, '')) = '' then stamp || E'\n' || val else btrim(notes) || E'\n\n---\n' || stamp || E'\n' || val end, modified_at = now()
    where case when p_ids is null then id in (select public.crm_match_ids(m, coalesce(p_filter, '{}'::jsonb))) else id = any(p_ids) end
      and (v_admin or owner_id = v_uid);
  elsif m = 'opportunity' and field = 'stage' then
    select count(*) into matched from public.crm_opportunities where case when p_ids is null then id in (select public.crm_match_ids(m, coalesce(p_filter, '{}'::jsonb))) else id = any(p_ids) end;
    update public.crm_opportunities set stage = val, modified_at = now() where case when p_ids is null then id in (select public.crm_match_ids(m, coalesce(p_filter, '{}'::jsonb))) else id = any(p_ids) end and (v_admin or owner_id = v_uid);
  elsif m = 'deal' then
    update public.deals set notes = case when btrim(coalesce(notes, '')) = '' then stamp || E'\n' || val else btrim(notes) || E'\n\n---\n' || stamp || E'\n' || val end
    where case when p_ids is null then id in (select public.crm_match_ids(m, coalesce(p_filter, '{}'::jsonb))) else id = any(p_ids) end;
  else raise exception 'Unknown list.' using errcode = '22023';
  end if;
  get diagnostics n = row_count;
  if m <> 'deal' then skipped := greatest(matched - n, 0); end if;
  return jsonb_build_object('count', n, 'updated', n, 'failed', 0, 'skipped', skipped);
end
$$;;
revoke all on function public.crm_mass_update(text, jsonb, text, text, uuid[]) from public, anon;
grant execute on function public.crm_mass_update(text, jsonb, text, text, uuid[]) to authenticated;
do $back$
declare got text;
begin
  select md5(pg_get_functiondef('public.crm_mass_update(text,jsonb,text,text,uuid[])'::regprocedure)) into got;
  if got is distinct from '5df9b84db268bb8fed43b21100cacb78' then
    raise exception 'rollback readback: crm_mass_update md5 %', got;
  end if;
end
$back$;
commit;
