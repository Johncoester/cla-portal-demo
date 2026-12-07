-- JN-CRM-MASS-OWNER (tracker row 570). Janine Santos.
-- Update a field can set Lead Owner, Client Owner, and Company Owner.
-- An owner is anyone who can open the CRM, and everyone the previous rule already allowed.
-- CRM access is the existing entry rule, not a new flag:
--   private.crm_module_user() is private.crm_user() and private.role_can('crm').
--   private.crm_user() is the CRM feature switch plus an admin, or role
--   Processor, Preprocessor, Sales Person, or Sales Team.
--   private.role_can('crm') is an admin, or the role_module_access row for module crm.
--   The shell uses the same people: canUseCrm in js/data/crm.js (an admin, or one of
--   those four roles whose Role access row for crm is on).
-- This file applies that per-person rule. It does not call crm_user() on the candidate,
-- because crm_user() reads the signed-in person and the portal-wide feature switch.
-- The previous choices stay: an active user with the tick, or an active Sales Person,
-- even when Role access has turned CRM off for that role. A disabled or removed person
-- stays off the list. A Sales Person can still assign a record only to themselves.
-- public.crm_owners on TEST calls private.rpc_crm_owners, so the Edit form and this
-- mass update use the same list. A database that still lists people inside
-- public.crm_owners gets the same predicate.
-- No table, index, policy, or RLS change. Grants on the owner functions are left as they are.
-- Mass update keeps the same revoke and grant as the live function.
-- NOT applied to hosted TEST by this commit. The portal lead applies it. Never run on production.
-- Rollback: supabase/rollbacks/20261207230000_crm_owner_crm_access.sql
-- Before definitions (md5 of pg_get_functiondef on PostgreSQL 16):
--   private.crm_owner_check(uuid, uuid, boolean)              e4fe2738160858a24876287a83d2479a
--   private.rpc_crm_owners()                                  b9bd5cf7ca5e0ce5fa2c798da72d9aee
--   public.crm_mass_update(text, jsonb, text, text, uuid[])   fd5a7c04d7750bf06671558ec1c6f947

begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';
set local search_path = pg_catalog, public, extensions;

do $drift$
declare
  got text;
  src text;
  old_list text := $o$p.status = 'active' and (p.can_own_crm or p.role = 'Sales Person')$o$;
begin
  if to_regclass('public.role_module_access') is null then
    raise exception 'drift: public.role_module_access is missing';
  end if;
  if to_regclass('public.profiles') is null then
    raise exception 'drift: public.profiles is missing';
  end if;
  got := md5(pg_get_functiondef('private.crm_owner_check(uuid, uuid, boolean)'::regprocedure));
  if got is distinct from 'e4fe2738160858a24876287a83d2479a' then
    raise exception 'drift: private.crm_owner_check md5 % (expected e4fe2738160858a24876287a83d2479a)', got;
  end if;
  got := md5(pg_get_functiondef('private.rpc_crm_owners()'::regprocedure));
  if got is distinct from 'b9bd5cf7ca5e0ce5fa2c798da72d9aee' then
    raise exception 'drift: private.rpc_crm_owners md5 % (expected b9bd5cf7ca5e0ce5fa2c798da72d9aee)', got;
  end if;
  got := md5(pg_get_functiondef('public.crm_mass_update(text, jsonb, text, text, uuid[])'::regprocedure));
  if got is distinct from 'fd5a7c04d7750bf06671558ec1c6f947' then
    raise exception 'drift: public.crm_mass_update md5 % (expected fd5a7c04d7750bf06671558ec1c6f947)', got;
  end if;
  if to_regprocedure('public.crm_owners()') is null then
    raise exception 'drift: public.crm_owners is missing';
  end if;
  src := pg_get_functiondef('public.crm_owners()'::regprocedure);
  if position('rpc_crm_owners' in src) = 0 and position(old_list in src) = 0 then
    raise exception 'drift: public.crm_owners is not the shared owner list (md5 %)', md5(src);
  end if;
end
$drift$;

create or replace function private.crm_owner_check(p_new uuid, p_old uuid, p_insert boolean)
returns uuid
language plpgsql
stable
security definer
set search_path = pg_catalog, public, extensions
as $fn$
begin
  -- A blank owner on a new record still becomes the signed-in salesperson when they
  -- may own records: the tick, an active Sales Person, or CRM access.
  if p_insert and p_new is null and private.effective_uid() is not null and not private.is_admin()
     and coalesce(private.me_role() in ('Sales Person', 'Sales Team'), false) then
    if exists (
      select 1 from public.profiles p
      where p.id = private.effective_uid() and p.status = 'active'
        and (
          p.can_own_crm
          or p.role = 'Sales Person'
          or p.is_admin
          or (
            p.role in ('Processor', 'Preprocessor', 'Sales Person', 'Sales Team')
            and coalesce((
              select bool_and(r.allowed) and count(*) = 1
              from public.role_module_access r
              where r.role = p.role and r.module = 'crm'
            ), false)
          )
        )
    ) then
      p_new := private.effective_uid();
    else
      raise exception 'The owner must be an active user who can own CRM records.'
        using errcode = 'P0001';
    end if;
  end if;
  if p_new is not null and p_new is distinct from p_old and not exists (
    select 1 from public.profiles p
    where p.id = p_new and p.status = 'active'
      and (
        p.can_own_crm
        or p.role = 'Sales Person'
        or p.is_admin
        or (
          p.role in ('Processor', 'Preprocessor', 'Sales Person', 'Sales Team')
          and coalesce((
            select bool_and(r.allowed) and count(*) = 1
            from public.role_module_access r
            where r.role = p.role and r.module = 'crm'
          ), false)
        )
      )
  ) then
    raise exception 'The owner must be an active user who can own CRM records.'
      using errcode = 'P0001';
  end if;
  if private.effective_uid() is not null and p_new is distinct from p_old
     and p_new is distinct from private.effective_uid() and not private.is_admin()
     and coalesce(private.me_role() = 'Sales Person', false) then
    raise exception 'A Sales Person can only assign records to themselves.'
      using errcode = 'P0001';
  end if;
  return p_new;
end
$fn$;

create or replace function private.rpc_crm_owners()
returns table(id uuid, name text, role text)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, extensions
as $fn$
begin
  perform private.crm_need();
  return query
  select p.id, btrim(p.first_name || ' ' || p.last_name), p.role
  from public.profiles p
  where p.status = 'active'
    and (
      p.can_own_crm
      or p.role = 'Sales Person'
      or p.is_admin
      or (
        p.role in ('Processor', 'Preprocessor', 'Sales Person', 'Sales Team')
        and coalesce((
          select bool_and(r.allowed) and count(*) = 1
          from public.role_module_access r
          where r.role = p.role and r.module = 'crm'
        ), false)
      )
    )
  order by 2;
end
$fn$;

-- The screen calls public.crm_owners. On TEST that calls private.rpc_crm_owners.
-- A copy that still writes the list itself gets the same people.
do $public_owners$
declare
  src text;
  old_list text := $o$p.status = 'active' and (p.can_own_crm or p.role = 'Sales Person')$o$;
  new_list text := $n$p.status = 'active' and (p.can_own_crm or p.role = 'Sales Person' or p.is_admin or (p.role in ('Processor', 'Preprocessor', 'Sales Person', 'Sales Team') and coalesce((select bool_and(r.allowed) and count(*) = 1 from public.role_module_access r where r.role = p.role and r.module = 'crm'), false)))$n$;
begin
  src := pg_get_functiondef('public.crm_owners()'::regprocedure);
  if position('rpc_crm_owners' in src) > 0 then
    return;
  end if;
  if position(new_list in src) > 0 then
    return;
  end if;
  if position(old_list in src) = 0 then
    raise exception 'drift: public.crm_owners does not list owners the way this file expects';
  end if;
  execute replace(src, old_list, new_list);
end
$public_owners$;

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
  col text;
  kind text;
  tbl text;
  owner_col text;
  set_sql text;
begin
  if auth.uid() is null then raise exception 'Sign in required.' using errcode = '42501'; end if;
  if p_ids is not null and cardinality(p_ids) > 100 then raise exception 'Select at most one page of records.' using errcode = '22023'; end if;
  if m = 'deal' and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('Processor', 'Preprocessor')) then
    raise exception 'The Processor has read-only access to the CRM.' using errcode = '42501';
  end if;
  select map.col_name, map.kind into col, kind from (values
    ('lead','notes','notes','notes'), ('lead','firstName','first_name','text'), ('lead','lastName','last_name','text'), ('lead','company','company','text'),
    ('lead','phone','phone','text'), ('lead','mobile','mobile','text'), ('lead','title','title','text'), ('lead','roleInCompany','role_in_company','pick'),
    ('lead','assistant','assistant','text'), ('lead','asstPhone','asst_phone','text'), ('lead','licenseNo','license_no','text'),
    ('lead','agentSplit','agent_split','num'), ('lead','salesVolumeLastYear','sales_volume_last_year','num'), ('lead','dealsClosedLastYear','deals_closed_last_year','int'),
    ('lead','street','crm_street','text'), ('lead','city','crm_city','text'), ('lead','state','crm_state','pick'), ('lead','zip','crm_zip','text'), ('lead','county','crm_county','text'),
    ('lead','relationshipStatus','status','text'), ('lead','leadSource','source','pick'),
    ('contact','notes','crm_notes','notes'), ('contact','firstName','first_name','text'), ('contact','lastName','last_name','text'), ('contact','company','company','text'),
    ('contact','phone','phone','text'), ('contact','mobile','mobile','text'), ('contact','title','title','text'), ('contact','roleInCompany','role_in_company','pick'),
    ('contact','assistant','assistant','text'), ('contact','asstPhone','asst_phone','text'), ('contact','licenseNo','license_no','text'),
    ('contact','street','crm_street','text'), ('contact','city','crm_city','text'), ('contact','state','crm_state','pick'), ('contact','zip','crm_zip','text'), ('contact','county','crm_county','text'),
    ('contact','agentSplit','agent_split','num'), ('contact','salesVolumeLastYear','sales_volume_last_year','num'), ('contact','dealsClosedLastYear','deals_closed_last_year','int'),
    ('contact','relationshipStatus','relationship_status','text'),
    ('account','notes','notes','notes'), ('account','name','name','text'), ('account','kind','kind','pick'), ('account','phone','phone','text'),
    ('account','website','website','text'), ('account','city','city','text'), ('account','state','state','pick'),
    ('opportunity','notes','notes','notes'), ('opportunity','name','name','text'), ('opportunity','stage','stage','pick'), ('opportunity','estVolume','est_volume','num'), ('opportunity','expectedClose','expected_close','date'),
    ('deal','notes','notes','notes'), ('deal','lenderName','lender_name','text'),
    ('lead','ownerId','owner_id','owner'), ('contact','ownerId','crm_owner_id','owner'), ('account','ownerId','owner_id','owner')
  ) as map(mod, fld, col_name, kind) where map.mod = m and map.fld = field;
  if col is null then raise exception 'That field cannot be changed for every selected record.' using errcode = '22023'; end if;
  if val = '' then raise exception 'Enter the new value.' using errcode = '22023'; end if;
  if kind = 'num' and val !~ '^[0-9]+(\.[0-9]+)?$' then raise exception 'Enter a number.' using errcode = '22023'; end if;
  if kind = 'int' and val !~ '^[0-9]+$' then raise exception 'Enter a number.' using errcode = '22023'; end if;
  if kind = 'date' and val !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Enter a date.' using errcode = '22023'; end if;
  -- Role and lead source follow the configured lists. One check for this value, not one per row.
  if field = 'roleInCompany' then
    perform private.crm_list_check('roleInCompany', val, null, null, false);
  elsif field = 'leadSource' then
    perform private.crm_list_check('leadSource', val, null, null, false);
  elsif kind = 'pick' and not (
    (field = 'state' and val in ('AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY'))
    or (field = 'kind' and val in ('brokerage', 'lender', 'payoff_lender', 'hoa', 'utility', 'other'))
    or (field = 'stage' and val in ('New', 'Meeting set', 'Proposal', 'Won', 'Lost'))
  ) then raise exception 'Choose a value from the list.' using errcode = '22023'; end if;
  if kind = 'int' and val::numeric > 2147483647 then raise exception 'Enter a number up to 2147483647.' using errcode = '22023'; end if;
  if kind = 'num' and col = 'agent_split' and val::numeric > 999.99 then raise exception 'Enter a number up to 999.99.' using errcode = '22023'; end if;
  if kind = 'num' and col = 'sales_volume_last_year' and val::numeric > 99999999999999.99 then raise exception 'Enter a smaller number.' using errcode = '22023'; end if;
  if kind = 'num' and col = 'est_volume' and val::numeric > 999999999999.99 then raise exception 'Enter a smaller number.' using errcode = '22023'; end if;
  if kind = 'date' then
    begin
      perform val::date;
    exception
      when datetime_field_overflow or invalid_datetime_format then
        raise exception 'Enter a real date.' using errcode = '22023';
    end;
  end if;
  -- One check for this owner, not one per row. The row trigger checks again on each record.
  if kind = 'owner' then
    begin
      perform val::uuid;
    exception
      when invalid_text_representation then
        raise exception 'Choose an owner from the list.' using errcode = '22023';
    end;
    perform private.crm_owner_check(val::uuid, null, false);
  end if;
  select coalesce(p.is_admin, false) into v_admin from public.profiles p where p.id = auth.uid() and p.status = 'active';
  v_admin := coalesce(v_admin, false);
  v_uid := auth.uid();
  if kind = 'notes' then
    select case when btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')) <> ''
      then btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, ''))
      else coalesce(nullif(btrim(p.email), ''), 'CLA Title') end into author
    from public.profiles p where p.id = auth.uid();
    stamp := to_char(timezone('America/New_York', clock_timestamp()), 'FMMon FMDD, YYYY') || ' — ' || coalesce(author, 'CLA Title');
    set_sql := format('%I = case when btrim(coalesce(%I, '''')) = '''' then $6 || E''\n'' || $7 else btrim(%I) || E''\n\n---\n'' || $6 || E''\n'' || $7 end', col, col, col);
  elsif kind = 'num' then set_sql := format('%I = $7::numeric', col);
  elsif kind = 'int' then set_sql := format('%I = $7::integer', col);
  elsif kind = 'date' then set_sql := format('%I = $7::date', col);
  elsif kind = 'owner' then set_sql := format('%I = $7::uuid', col);
  else set_sql := format('%I = $7', col); -- text and picklist
  end if;
  tbl := case m when 'lead' then 'public.crm_leads' when 'contact' then 'public.contacts' when 'account' then 'public.crm_accounts' when 'opportunity' then 'public.crm_opportunities' else 'public.deals' end;
  owner_col := case when m = 'contact' then 'crm_owner_id' when m = 'deal' then '' else 'owner_id' end;
  if m <> 'deal' then set_sql := set_sql || ', modified_at = now()'; end if;
  if m = 'contact' then set_sql := set_sql || ', modified_by = $3'; end if;
  execute format(
    'select count(*) from %s where (case when $1::uuid[] is null then id in (select public.crm_match_ids($2, coalesce($4, ''{}''::jsonb))) else id = any($1) end)',
    tbl) into matched using p_ids, m, v_uid, p_filter, v_admin, stamp, val;
  begin
    execute format(
      'update %s set %s where (case when $1::uuid[] is null then id in (select public.crm_match_ids($2, coalesce($4, ''{}''::jsonb))) else id = any($1) end)%s',
      tbl, set_sql, case when owner_col = '' then '' else format(' and ($5 or %I = $3)', owner_col) end)
      using p_ids, m, v_uid, p_filter, v_admin, stamp, val;
    get diagnostics n = row_count;
  exception
    when numeric_value_out_of_range then
      raise exception 'That number is too large for this field.' using errcode = '22023';
    when datetime_field_overflow then
      raise exception 'Enter a real date.' using errcode = '22023';
  end;
  if m <> 'deal' then skipped := greatest(matched - n, 0); end if;
  return jsonb_build_object('count', n, 'updated', n, 'failed', 0, 'skipped', skipped);
end
$$;


revoke all on function public.crm_mass_update(text, jsonb, text, text, uuid[]) from public, anon;
grant execute on function public.crm_mass_update(text, jsonb, text, text, uuid[]) to authenticated;

do $readback$
declare
  src text;
  got text;
  new_list text := $n$p.can_own_crm or p.role = 'Sales Person' or p.is_admin$n$;
begin
  src := pg_get_functiondef('private.crm_owner_check(uuid, uuid, boolean)'::regprocedure);
  got := md5(src);
  if got is distinct from 'b9c4cd8729ea9e90a7d54b0b3b046dbf' then
    raise exception 'result md5 private.crm_owner_check % (expected b9c4cd8729ea9e90a7d54b0b3b046dbf)', got;
  end if;
  if position('role_module_access' in src) = 0 or position('only assign records to themselves' in src) = 0 then
    raise exception 'readback: the owner check dropped CRM access or the assign-to-self rule';
  end if;
  src := pg_get_functiondef('private.rpc_crm_owners()'::regprocedure);
  got := md5(src);
  if got is distinct from '6febfc59d2cb15d96696277ce21830bb' then
    raise exception 'result md5 private.rpc_crm_owners % (expected 6febfc59d2cb15d96696277ce21830bb)', got;
  end if;
  if position('module = ''crm''' in src) = 0 or position('crm_need' in src) = 0 then
    raise exception 'readback: the owner list is not limited to CRM access';
  end if;
  src := pg_get_functiondef('public.crm_mass_update(text, jsonb, text, text, uuid[])'::regprocedure);
  got := md5(src);
  if got is distinct from 'c0e758ad9c5224494b58b1ec54ab40bf' then
    raise exception 'result md5 public.crm_mass_update % (expected c0e758ad9c5224494b58b1ec54ab40bf)', got;
  end if;
  if position('private.crm_owner_check' in src) = 0 or position('''owner''' in src) = 0 then
    raise exception 'readback: mass update does not check the owner';
  end if;
  if position('for r in' in lower(src)) > 0 then
    raise exception 'mass update walks one row at a time';
  end if;
  src := pg_get_functiondef('public.crm_owners()'::regprocedure);
  if position('rpc_crm_owners' in src) = 0 and position(new_list in src) = 0 then
    raise exception 'readback: public.crm_owners is not the shared owner list';
  end if;
end
$readback$;

commit;
