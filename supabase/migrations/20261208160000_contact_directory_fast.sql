-- Place Order contact directory: read who is calling once, then one pass over contacts.
-- Cause: private.rpc_contact_directory called private.contact_visible and private.contact_info_visible
-- on every contact. Each of those starts a new statement, so the caller's role, admin flag and
-- contact id were looked up again for every row. On TEST (aqcervntopidtcazcmlv, 2026-12-08) a
-- Super admin's empty search was about 1.95 s for 1,526 contacts (about 34.4 kB on the wire).
-- Fix: the same rules, read once. A processor, preprocessor or admin (the people contact_visible
-- already lets see every contact, and who are staff so email and phone stay visible) gets one
-- scan. Everyone else is limited to the deals they can already open, decided in one set, not
-- once per contact. Rows, columns, order, search and who sees an email stay the same.
-- Unchanged: public.contact_directory (the invoker wrapper), RLS policies, grants, indexes,
-- and the shared helpers. No table is created or changed.
-- The staff shortcut (a staff person who is not a processor/admin sees every contact on a deal
-- they can open, with email and phone) matches the guarded helper bodies below. The outside-user
-- pass copies private.participant_visible, private.side_of and private.my_side into one set, so
-- those three are guarded too. A later edit to a guarded helper does not flow into this function
-- until this file is rewritten.
-- Read from TEST on 2026-12-08. Not applied here. The lead applies this file, TEST only, after merge.
-- Never production (bxixxgcqxmtzkrolywas).
-- Rollback: supabase/rollbacks/20261208160000_contact_directory_fast.sql
begin;
set local lock_timeout = '3s';

do $guard$
declare got text;
begin
  got := md5(pg_get_functiondef('private.rpc_contact_directory(text)'::regprocedure));
  if got is distinct from 'ebe44b8bce9bb61319b5ab68b997004f'
     and got is distinct from '2f33a579854e031550287131cd0533c8' then
    raise exception 'drift: private.rpc_contact_directory(text) md5 %, expected ebe44b8bce9bb61319b5ab68b997004f (the live per-row directory) or 2f33a579854e031550287131cd0533c8 (this fast body)', got;
  end if;
  if got = 'ebe44b8bce9bb61319b5ab68b997004f' then
    got := md5(pg_get_functiondef('public.contact_directory(text)'::regprocedure));
    if got is distinct from 'dbfa5981a00bb3de7032b47c1ce4a218' then
      raise exception 'drift: public.contact_directory(text) md5 %, expected dbfa5981a00bb3de7032b47c1ce4a218 (the live invoker wrapper, left unchanged)', got;
    end if;
    got := md5(pg_get_functiondef('private.contact_visible(uuid)'::regprocedure));
    if got is distinct from '66d2b2904cadb44ab6f804d7ca2af13a' then
      raise exception 'drift: private.contact_visible(uuid) md5 %, expected 66d2b2904cadb44ab6f804d7ca2af13a', got;
    end if;
    got := md5(pg_get_functiondef('private.contact_info_visible(uuid)'::regprocedure));
    if got is distinct from '67a37795827626e05f9d0b870a5c9aa9' then
      raise exception 'drift: private.contact_info_visible(uuid) md5 %, expected 67a37795827626e05f9d0b870a5c9aa9', got;
    end if;
    got := md5(pg_get_functiondef('private.can_access_deal(uuid)'::regprocedure));
    if got is distinct from 'fa58c7601f4abfe643f7ced756ea5802' then
      raise exception 'drift: private.can_access_deal(uuid) md5 %, expected fa58c7601f4abfe643f7ced756ea5802', got;
    end if;
    got := md5(pg_get_functiondef('private.linked_agent_roles(uuid,uuid)'::regprocedure));
    if got is distinct from '286a729f5ac4690eef63ee8313d926cf' then
      raise exception 'drift: private.linked_agent_roles(uuid,uuid) md5 %, expected 286a729f5ac4690eef63ee8313d926cf', got;
    end if;
    got := md5(pg_get_functiondef('private.is_processor()'::regprocedure));
    if got is distinct from '4be8d0c8eed8e3b2e299c008bdef1c26' then
      raise exception 'drift: private.is_processor() md5 %, expected 4be8d0c8eed8e3b2e299c008bdef1c26', got;
    end if;
    got := md5(pg_get_functiondef('private.is_admin()'::regprocedure));
    if got is distinct from 'd7c18da4709a0976f6d1557942732c4e' then
      raise exception 'drift: private.is_admin() md5 %, expected d7c18da4709a0976f6d1557942732c4e', got;
    end if;
    got := md5(pg_get_functiondef('private.is_staffish()'::regprocedure));
    if got is distinct from '98f99dc0424e4b87a878b141046a706c' then
      raise exception 'drift: private.is_staffish() md5 %, expected 98f99dc0424e4b87a878b141046a706c', got;
    end if;
    got := md5(pg_get_functiondef('private.is_pure_buyer(uuid)'::regprocedure));
    if got is distinct from 'f6290d09ee7b1ae333c5856c0e11023b' then
      raise exception 'drift: private.is_pure_buyer(uuid) md5 %, expected f6290d09ee7b1ae333c5856c0e11023b', got;
    end if;
    got := md5(pg_get_functiondef('private.is_pure_seller(uuid)'::regprocedure));
    if got is distinct from 'bdd1da3ebf28a05176bf5f9c004f94d8' then
      raise exception 'drift: private.is_pure_seller(uuid) md5 %, expected bdd1da3ebf28a05176bf5f9c004f94d8', got;
    end if;
    got := md5(pg_get_functiondef('private.deal_role(uuid)'::regprocedure));
    if got is distinct from '2e3ae08cd0a7ef275c4c2630cffcca06' then
      raise exception 'drift: private.deal_role(uuid) md5 %, expected 2e3ae08cd0a7ef275c4c2630cffcca06', got;
    end if;
    got := md5(pg_get_functiondef('private.me_role()'::regprocedure));
    if got is distinct from '4deeece01db013af9bcc571637d1a04a' then
      raise exception 'drift: private.me_role() md5 %, expected 4deeece01db013af9bcc571637d1a04a', got;
    end if;
    got := md5(pg_get_functiondef('private.participant_visible(uuid,text)'::regprocedure));
    if got is distinct from '6a1dcb5688870d6a3ec0cbd066b061c2' then
      raise exception 'drift: private.participant_visible(uuid,text) md5 %, expected 6a1dcb5688870d6a3ec0cbd066b061c2', got;
    end if;
    got := md5(pg_get_functiondef('private.side_of(text)'::regprocedure));
    if got is distinct from '8eca3a5777251129badd0f1309fb0867' then
      raise exception 'drift: private.side_of(text) md5 %, expected 8eca3a5777251129badd0f1309fb0867', got;
    end if;
    got := md5(pg_get_functiondef('private.my_side(uuid)'::regprocedure));
    if got is distinct from 'e1e6103474a008c0dd0aa47a7996d7db' then
      raise exception 'drift: private.my_side(uuid) md5 %, expected e1e6103474a008c0dd0aa47a7996d7db', got;
    end if;
  end if;
end
$guard$;

create or replace function private.rpc_contact_directory(p_search text default ''::text)
returns table (id uuid, profile_id uuid, first_name text, last_name text, company text, email text, phone text, contact_hidden boolean)
language plpgsql
stable
security definer
set search_path to 'pg_catalog', 'public', 'extensions'
as $function$
#variable_conflict use_column
declare
  -- CONTACT-DIRECTORY-FAST: one read of the caller, then one pass. Not a per-row helper.
  v_uid uuid := private.effective_uid();
  v_role text := private.me_role();
  v_admin boolean := private.is_admin();
  v_staff boolean := private.is_staffish();
  v_see_all boolean := private.is_processor() or v_admin;
  v_me uuid := private.my_contact_id();
  v_demo boolean := private.viewer_is_demo();
  v_search text := coalesce(p_search, '');
  v_all_deals boolean := v_admin or coalesce(v_role in ('Processor', 'Sales Team', 'Transaction Coordinator'), false);
begin
  -- contact_visible's first clause, and contact_info_visible's staff clause, are constant for the call.
  -- Processors, preprocessors and admins already see every contact, with email and phone.
  if v_see_all and v_staff then
    return query
    select c.id, c.profile_id, c.first_name, c.last_name, c.company, c.email, c.phone, false
    from public.contacts c
    where v_search = ''
       or (c.first_name || ' ' || c.last_name || ' ' || c.company || ' ' || c.email) ilike '%' || v_search || '%'
    order by c.first_name, c.last_name;
    return;
  end if;

  return query
  with acc as materialized (
    select d.id
    from public.deals d
    where v_role is not null
      and (v_all_deals or (v_role = 'Preprocessor' and d.is_demo is not distinct from v_demo))
    union
    select s.deal_id
    from public.deal_sales_people s
    where v_role is not null
      and v_role in ('Sales Person', 'Sales Team')
      and s.sales_id = v_uid
    union
    select p.deal_id
    from public.deal_participants p
    where v_role is not null
      and v_me is not null
      and p.contact_id = v_me
    union
    select p.deal_id
    from public.agent_tc_links l
    join public.contacts tc on tc.id = l.tc_contact_id and tc.profile_id = v_uid
    join public.deal_participants p on p.contact_id = l.agent_contact_id and p.role in ('Buyer Agent', 'Listing Agent')
    where v_role = 'Outside user'
    union
    select x.deal_id
    from public.deal_participants x
    join public.contacts tc on tc.id = x.contact_id and tc.profile_id = v_uid
    join public.deal_participants a
      on a.deal_id = x.deal_id
     and a.role = case x.role when 'Buyer Agent TC' then 'Buyer Agent' else 'Listing Agent' end
    where v_role = 'Outside user'
      and x.role in ('Buyer Agent TC', 'Listing Agent TC')
  ),
  dealctx as materialized (
    select a.id,
           case when v_staff then null else private.deal_role(a.id) end as drole,
           case when v_staff then false else private.is_pure_buyer(a.id) end as pure_buyer,
           case when v_staff then false else private.is_pure_seller(a.id) end as pure_seller,
           case when v_staff then 'staff'::text else private.my_side(a.id) end as side
    from acc a
  ),
  vis as (
    select p.contact_id,
           bool_or(
             case
               when v_staff then true
               else (
                 not (d.drole in ('Client-Buyer', 'Client-Seller') and p.role like 'Client-%' and p.role <> d.drole)
                 and not (p.role = 'Listing Agent' and d.pure_buyer)
                 and not (p.role = 'Buyer Agent' and d.pure_seller)
                 and (private.side_of(p.role) is null or private.side_of(p.role) = d.side)
               )
             end
           ) as row_ok,
           bool_or(
             case
               when v_staff then true
               else (
                 not (d.drole in ('Client-Buyer', 'Client-Seller') and p.role like 'Client-%' and p.role <> d.drole)
                 and not (p.role = 'Listing Agent' and d.pure_buyer)
                 and not (p.role = 'Buyer Agent' and d.pure_seller)
                 and (private.side_of(p.role) is null or private.side_of(p.role) = d.side)
               )
             end
           ) as info_ok
    from public.deal_participants p
    join dealctx d on d.id = p.deal_id
    group by p.contact_id
  ),
  picked as (
    select c.id, c.profile_id, c.first_name, c.last_name, c.company, c.email as raw_email, c.phone as raw_phone,
           (v_staff or c.id = v_me or coalesce(v.info_ok, false)) as info
    from public.contacts c
    left join vis v on v.contact_id = c.id
    where v_see_all
       or c.id = v_me
       or coalesce(v.row_ok, false)
  )
  select p.id, p.profile_id, p.first_name, p.last_name, p.company,
         case when p.info then p.raw_email else '' end,
         case when p.info then p.raw_phone else '' end,
         not p.info
  from picked p
  where v_search = ''
     or (p.first_name || ' ' || p.last_name || ' ' || p.company || case when p.info then ' ' || p.raw_email else '' end) ilike '%' || v_search || '%'
  order by p.first_name, p.last_name;
end
$function$;

revoke all on function private.rpc_contact_directory(text) from public, anon;
do $svc$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    revoke all on function private.rpc_contact_directory(text) from service_role;
  end if;
end
$svc$;
grant execute on function private.rpc_contact_directory(text) to authenticated;

do $readback$
declare def text := pg_get_functiondef('private.rpc_contact_directory(text)'::regprocedure);
begin
  if md5(def) is distinct from '2f33a579854e031550287131cd0533c8' then
    raise exception 'readback: private.rpc_contact_directory md5 %, expected 2f33a579854e031550287131cd0533c8', md5(def);
  end if;
  if md5(pg_get_functiondef('public.contact_directory(text)'::regprocedure)) is distinct from 'dbfa5981a00bb3de7032b47c1ce4a218' then
    raise exception 'readback: the public wrapper changed';
  end if;
  if not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname = 'rpc_contact_directory'
      and pg_get_function_identity_arguments(p.oid) = 'p_search text'
      and p.provolatile = 's' and p.prosecdef
      and p.proconfig = array['search_path=pg_catalog, public, extensions']::text[]
      and pg_get_userbyid(p.proowner) = 'postgres'
  ) then
    raise exception 'readback: private.rpc_contact_directory is not stable security definer with the locked search_path, owned by postgres';
  end if;
  if not has_function_privilege('authenticated', 'private.rpc_contact_directory(text)', 'execute')
     or not has_function_privilege('authenticated', 'public.contact_directory(text)', 'execute') then
    raise exception 'readback: authenticated lost execute';
  end if;
  if has_function_privilege('anon', 'private.rpc_contact_directory(text)', 'execute')
     or has_function_privilege('anon', 'public.contact_directory(text)', 'execute')
     or has_function_privilege('public', 'private.rpc_contact_directory(text)', 'execute')
     or has_function_privilege('public', 'public.contact_directory(text)', 'execute') then
    raise exception 'readback: anon or public can execute the directory';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role')
     and has_function_privilege('service_role', 'private.rpc_contact_directory(text)', 'execute') then
    raise exception 'readback: service_role can execute the private directory';
  end if;
end
$readback$;

commit;
