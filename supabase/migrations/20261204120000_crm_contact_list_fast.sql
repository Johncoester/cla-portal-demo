-- CRM contact list: build every row set-based, once per call, and add a paged list and a light prev/next.
-- Cause: private.rpc_crm_contact_list ran private.crm_contact_json for every pooled contact. Each row called
-- crm_in_pool, crm_name, crm_linked, crm_editor and crm_person_json (all SECURITY DEFINER SQL functions) plus six
-- correlated subqueries. TEST measured 1.8-5.2 s for ~1,260 contacts; the 8 s authenticated timeout was hit.
-- Fix: private.crm_contact_rows(uuid[]) builds the SAME jsonb per row with the pool test, owner and rep names, the
-- linked flag and the edit flag inlined and read once per call (no per-row private.* helper). The list returns
-- the same JSON as before, so every caller keeps working. Two additive reads are added for pages that must not
-- need the whole list: crm_contact_page (limit/offset/search, total) and crm_contact_nav (prev/next/position).
-- Unchanged: crm_contact_json (still used by crm_contact_detail), the detail RPC, every shared helper, RLS, the
-- triggers on public.contacts. No table, index or policy is created, changed or dropped.
-- Read from TEST (aqcervntopidtcazcmlv) on 2026-12-04. Not applied here. The lead applies this file, TEST only, after merge.
-- Stamp: confirm it sorts after TEST's newest applied migration at apply time.
-- Rollback: supabase/rollbacks/20261204120000_crm_contact_list_fast.sql
begin;
set local lock_timeout = '3s';

do $guard$
declare got text;
begin
  got := md5(pg_get_functiondef('private.rpc_crm_contact_list()'::regprocedure));
  if got is distinct from '7c9ff63a722a21f702e5f0ed30193cb1' then raise exception 'drift: private.rpc_crm_contact_list() md5 %, expected 7c9ff63a722a21f702e5f0ed30193cb1 (the live list body (per-row crm_contact_json + crm_in_pool))', got; end if;
  got := md5(pg_get_functiondef('public.crm_contact_list()'::regprocedure));
  if got is distinct from '591761963834214effc679e5b95aa5c4' then raise exception 'drift: public.crm_contact_list() md5 %, expected 591761963834214effc679e5b95aa5c4 (the live public wrapper)', got; end if;
  got := md5(pg_get_functiondef('private.crm_contact_json(uuid)'::regprocedure));
  if got is distinct from '05fae98f628ef4d2a4cea3de4a31d73f' then raise exception 'drift: private.crm_contact_json(uuid) md5 %, expected 05fae98f628ef4d2a4cea3de4a31d73f (the per-row builder whose key list private.crm_contact_rows copies)', got; end if;
  got := md5(pg_get_functiondef('private.crm_in_pool(uuid)'::regprocedure));
  if got is distinct from '95ea74e3e8cfad30e84bb98ac6d82913' then raise exception 'drift: private.crm_in_pool(uuid) md5 %, expected 95ea74e3e8cfad30e84bb98ac6d82913 (pool rule inlined as NOT EXISTS)', got; end if;
  got := md5(pg_get_functiondef('private.crm_linked(uuid)'::regprocedure));
  if got is distinct from 'e1ceb029b94d5d1fd463216338d61fe4' then raise exception 'drift: private.crm_linked(uuid) md5 %, expected e1ceb029b94d5d1fd463216338d61fe4 (linked rule inlined once per call)', got; end if;
  got := md5(pg_get_functiondef('private.crm_name(uuid)'::regprocedure));
  if got is distinct from 'c0cf40a9f8f6955b75d137c5a65cce33' then raise exception 'drift: private.crm_name(uuid) md5 %, expected c0cf40a9f8f6955b75d137c5a65cce33 (name rule inlined)', got; end if;
  got := md5(pg_get_functiondef('private.crm_editor()'::regprocedure));
  if got is distinct from '0491aced42cdf750d0306e0436773b2c' then raise exception 'drift: private.crm_editor() md5 %, expected 0491aced42cdf750d0306e0436773b2c (edit flag read once per call)', got; end if;
  got := md5(pg_get_functiondef('private.crm_person_json(jsonb)'::regprocedure));
  if got is distinct from 'd8237ba82b4c6e01aeb0458638afbf59' then raise exception 'drift: private.crm_person_json(jsonb) md5 %, expected d8237ba82b4c6e01aeb0458638afbf59 (person fields, still called)', got; end if;
  got := md5(pg_get_functiondef('private.crm_need(boolean)'::regprocedure));
  if got is distinct from 'bc6da2ae9c3d950b9a4e09c82a119df8' then raise exception 'drift: private.crm_need(boolean) md5 %, expected bc6da2ae9c3d950b9a4e09c82a119df8 (access gate, still called first)', got; end if;
  if to_regprocedure('private.crm_contact_rows(uuid[])') is not null then raise exception 'drift: private.crm_contact_rows already exists'; end if;
  if to_regprocedure('private.rpc_crm_contact_page(integer,integer,text,boolean)') is not null
     or to_regprocedure('public.crm_contact_page(integer,integer,text,boolean)') is not null then raise exception 'drift: crm_contact_page already exists'; end if;
  if to_regprocedure('private.rpc_crm_contact_nav(uuid)') is not null
     or to_regprocedure('public.crm_contact_nav(uuid)') is not null then raise exception 'drift: crm_contact_nav already exists'; end if;
end
$guard$;

create or replace function private.crm_contact_rows(p_ids uuid[] default null)
returns table (id uuid, j jsonb)
language sql stable security definer
set search_path to 'pg_catalog', 'public', 'extensions'
as $function$
  with ctx as materialized (
    select private.effective_uid() as uid,
           coalesce(private.me_role() in ('Sales Person', 'Sales Team'), false) as sales,
           private.crm_editor() as editor)
  select c.id,
    jsonb_build_object('id', c.id, 'name', btrim(c.first_name || ' ' || c.last_name), 'firstName', c.first_name, 'lastName', c.last_name, 'email', c.email, 'phone', c.phone, 'company', c.company,
      'contactType', c.contact_type, 'hasLogin', c.profile_id is not null, 'ownerId', c.crm_owner_id,
      'ownerName', coalesce((select btrim(o.first_name || ' ' || o.last_name) || case when o.status = 'removed' then ' (removed)' else '' end from public.profiles o where o.id = c.crm_owner_id), ''),
      'accountId', c.account_id, 'accountName', coalesce(a.name, ''), 'stage', c.crm_stage, 'lastContactedOn', c.last_contacted_on,
      'companyName', coalesce(a.name, c.company),
      'tags', to_jsonb(c.tags), 'notes', c.crm_notes, 'description', c.crm_notes, 'archived', c.crm_archived_at is not null, 'fromLeadId', c.crm_lead_id,
      'linked', ctx.sales and (
          exists (select 1 from public.client_sales_reps l where l.client_id = c.profile_id and l.sales_id = ctx.uid)
          or exists (select 1 from public.deal_participants dp join public.deal_sales_people s on s.deal_id = dp.deal_id where dp.contact_id = c.id and s.sales_id = ctx.uid)),
      'canEdit', ctx.editor,
      'leadSource', c.lead_source, 'relationshipStatus', coalesce(c.relationship_status, ''), 'custom', c.custom,
      'salesReps', coalesce((select jsonb_agg(jsonb_build_object('id', l.sales_id, 'name', (select btrim(sp.first_name || ' ' || sp.last_name) || case when sp.status = 'removed' then ' (removed)' else '' end from public.profiles sp where sp.id = l.sales_id)))
                             from public.client_sales_reps l where l.client_id = c.profile_id), '[]'::jsonb),
      'orders', (select count(distinct dp.deal_id) from public.deal_participants dp where dp.contact_id = c.id),
      'volume', coalesce((select sum(d.purchase_price) from public.deals d where d.status <> 'Cancelled' and exists (select 1 from public.deal_participants dp where dp.deal_id = d.id and dp.contact_id = c.id)), 0),
      'createdAt', c.created_at, 'modifiedAt', c.modified_at)
    || private.crm_person_json(to_jsonb(c))
  from public.contacts c
  cross join ctx
  left join public.crm_accounts a on a.id = c.account_id
  where (p_ids is null or c.id = any (p_ids))
    and not exists (select 1 from public.profiles p where p.id = c.profile_id and p.role <> 'Outside user' and p.status <> 'removed')
$function$;

create or replace function private.rpc_crm_contact_list()
returns jsonb
language plpgsql stable security definer
set search_path to 'pg_catalog', 'public', 'extensions'
as $function$
begin perform private.crm_need();
  return coalesce((select jsonb_agg(r.j) from private.crm_contact_rows(null) r), '[]'::jsonb); end $function$;

create or replace function private.rpc_crm_contact_page(p_limit integer default 50, p_offset integer default 0, p_search text default null, p_include_archived boolean default false)
returns jsonb
language plpgsql stable security definer
set search_path to 'pg_catalog', 'public', 'extensions'
as $function$
declare
  lim integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  off integer := greatest(coalesce(p_offset, 0), 0);
  q text := nullif(btrim(coalesce(p_search, '')), '');
  pat text;
  total bigint;
  ids uuid[];
begin
  perform private.crm_need();
  if q is not null then pat := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%'; end if;
  select count(*) into total from public.contacts c
   where not exists (select 1 from public.profiles p where p.id = c.profile_id and p.role <> 'Outside user' and p.status <> 'removed')
     and (p_include_archived or c.crm_archived_at is null)
     and (pat is null or btrim(c.first_name || ' ' || c.last_name) ilike pat or c.email ilike pat or c.phone ilike pat or c.company ilike pat);
  select coalesce(array_agg(z.id order by z.nm, z.id), '{}') into ids from (
    select c.id, lower(btrim(c.first_name || ' ' || c.last_name)) as nm from public.contacts c
     where not exists (select 1 from public.profiles p where p.id = c.profile_id and p.role <> 'Outside user' and p.status <> 'removed')
       and (p_include_archived or c.crm_archived_at is null)
       and (pat is null or btrim(c.first_name || ' ' || c.last_name) ilike pat or c.email ilike pat or c.phone ilike pat or c.company ilike pat)
     order by 2, 1 limit lim offset off) z;
  return jsonb_build_object('total', total, 'limit', lim, 'offset', off,
    'rows', coalesce((select jsonb_agg(r.j order by u.ord) from unnest(ids) with ordinality u(id, ord) join private.crm_contact_rows(ids) r on r.id = u.id), '[]'::jsonb));
end $function$;

create or replace function private.rpc_crm_contact_nav(p_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path to 'pg_catalog', 'public', 'extensions'
as $function$
declare out jsonb;
begin
  perform private.crm_need();
  with pool as materialized (
    select c.id, lower(btrim(c.first_name || ' ' || c.last_name)) as nm, btrim(c.first_name || ' ' || c.last_name) as name
      from public.contacts c
     where not exists (select 1 from public.profiles p where p.id = c.profile_id and p.role <> 'Outside user' and p.status <> 'removed')
       and (c.crm_archived_at is null or c.id = p_id)),
  me as (select nm, id from pool where id = p_id)
  select jsonb_build_object('pos', (select count(*) from pool x, me where (x.nm, x.id) <= (me.nm, me.id)), 'total', (select count(*) from pool),
      'prev', (select jsonb_build_object('id', x.id, 'name', x.name) from pool x, me where (x.nm, x.id) < (me.nm, me.id) order by x.nm desc, x.id desc limit 1),
      'next', (select jsonb_build_object('id', x.id, 'name', x.name) from pool x, me where (x.nm, x.id) > (me.nm, me.id) order by x.nm, x.id limit 1))
    into out from me;
  return out;
end $function$;

create or replace function public.crm_contact_page(p_limit integer default 50, p_offset integer default 0, p_search text default null, p_include_archived boolean default false)
returns jsonb language plpgsql stable set search_path to 'pg_catalog', 'public', 'extensions'
as $function$ begin return private.rpc_crm_contact_page(p_limit, p_offset, p_search, p_include_archived); end $function$;

create or replace function public.crm_contact_nav(p_id uuid)
returns jsonb language plpgsql stable set search_path to 'pg_catalog', 'public', 'extensions'
as $function$ begin return private.rpc_crm_contact_nav(p_id); end $function$;

revoke all on function private.crm_contact_rows(uuid[]) from public, anon, authenticated;
grant execute on function private.crm_contact_rows(uuid[]) to postgres;
revoke all on function private.rpc_crm_contact_page(integer, integer, text, boolean) from public, anon;
revoke all on function private.rpc_crm_contact_nav(uuid) from public, anon;
revoke all on function public.crm_contact_page(integer, integer, text, boolean) from public, anon;
revoke all on function public.crm_contact_nav(uuid) from public, anon;
grant execute on function private.rpc_crm_contact_page(integer, integer, text, boolean) to postgres, authenticated;
grant execute on function private.rpc_crm_contact_nav(uuid) to postgres, authenticated;
grant execute on function public.crm_contact_page(integer, integer, text, boolean) to postgres, authenticated;
grant execute on function public.crm_contact_nav(uuid) to postgres, authenticated;
do $svc$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.crm_contact_page(integer, integer, text, boolean) to service_role;
    grant execute on function public.crm_contact_nav(uuid) to service_role;
  end if;
end $svc$;

do $readback$
declare n int;
begin
  if position('crm_contact_rows' in pg_get_functiondef('private.rpc_crm_contact_list()'::regprocedure)) = 0 then
    raise exception 'readback: the list does not use crm_contact_rows'; end if;
  if has_function_privilege('authenticated', 'private.crm_contact_rows(uuid[])', 'execute')
     or has_function_privilege('public', 'private.crm_contact_rows(uuid[])', 'execute') then
    raise exception 'readback: crm_contact_rows must not be callable by clients (it has no staff check)'; end if;
  if not has_function_privilege('authenticated', 'public.crm_contact_list()', 'execute')
     or not has_function_privilege('authenticated', 'private.rpc_crm_contact_list()', 'execute')
     or not has_function_privilege('authenticated', 'public.crm_contact_page(integer,integer,text,boolean)', 'execute')
     or not has_function_privilege('authenticated', 'public.crm_contact_nav(uuid)', 'execute') then
    raise exception 'readback: authenticated lost or never got execute'; end if;
  if has_function_privilege('anon', 'public.crm_contact_page(integer,integer,text,boolean)', 'execute')
     or has_function_privilege('anon', 'public.crm_contact_nav(uuid)', 'execute') then
    raise exception 'readback: anon can execute a new contact function'; end if;
  -- same JSON as the per-row builder for up to 300 contacts (no caller identity here, so linked/canEdit are false in both)
  select count(*) into n from private.crm_contact_rows(array(select id from public.contacts order by id limit 300)) r
   where r.j is distinct from private.crm_contact_json(r.id);
  if n <> 0 then raise exception 'readback: % rows differ from private.crm_contact_json', n; end if;
end
$readback$;

commit;
