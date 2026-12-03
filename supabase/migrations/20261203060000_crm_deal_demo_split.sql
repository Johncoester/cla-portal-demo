-- A demo CRM account could read a real deal, and a real account could read a
-- demo deal. The deals list that uses private.crm_visible_deal_ids() already
-- keeps those apart (deal.is_demo must equal the viewer's demo flag). This
-- file puts that same check on private.crm_deal_visible.
-- The one-deal read, the one-deal order fields, invited meetings, the deals
-- list, follow-ups, and the activity policies all call crm_deal_visible, so
-- they pick up the split without a second check.
-- Stamp 20261203060000 is a placeholder. Set the final stamp after TEST
-- records the version for 20261203050000. lock_timeout is 3 seconds.
-- Not applied by this pull request. TEST only, after merge. Never production.
-- Rollback: supabase/rollbacks/20261203060000_crm_deal_demo_split.sql
begin;
set local lock_timeout = '3s';

do $guard$
declare
  definer boolean;
  vol "char";
  conf text;
  owner_name text;
  body_md5 text;
begin
  if to_regprocedure('private.crm_deal_visible(uuid)') is null then
    raise exception 'drift: private.crm_deal_visible(uuid) is missing';
  end if;
  if to_regprocedure('private.viewer_is_demo()') is null then
    raise exception 'drift: private.viewer_is_demo() is missing';
  end if;
  select p.prosecdef, p.provolatile, coalesce(array_to_string(p.proconfig, ','), ''), r.rolname, md5(p.prosrc)
    into definer, vol, conf, owner_name, body_md5
  from pg_proc p
  join pg_roles r on r.oid = p.proowner
  where p.oid = 'private.crm_deal_visible(uuid)'::regprocedure;
  if not coalesce(definer, false) or vol is distinct from 's' or owner_name is distinct from 'postgres'
     or conf !~ 'search_path=' then
    raise exception 'drift: crm_deal_visible is not the live security-definer function';
  end if;
  if body_md5 is distinct from 'f4a3207a87afb40312b5eb82daf3d009' then
    raise exception 'drift: crm_deal_visible is not the TEST body (md5 %)', body_md5;
  end if;

  -- These are the bodies from 20261203050000. Re-read them on TEST after that
  -- file is applied, and stop if a stored body does not match.
  select md5(p.prosrc) into body_md5 from pg_proc p
    where p.oid = 'private.rpc_crm_invited_meetings(text,uuid)'::regprocedure;
  if body_md5 is distinct from 'f61b1335966978c39a6efcb02a277685' then
    raise exception 'drift: invited meetings is not the 20261203050000 body (md5 %)', body_md5;
  end if;
  select p.prosecdef, p.provolatile, md5(p.prosrc) into definer, vol, body_md5
    from pg_proc p where p.oid = 'public.crm_deal_one(uuid)'::regprocedure;
  if not coalesce(definer, false) or vol is distinct from 's'
     or body_md5 is distinct from 'e887b316e71e7a15a979d0a30012ad18' then
    raise exception 'drift: crm_deal_one is not the 20261203050000 body (md5 %)', body_md5;
  end if;
  select p.prosecdef, p.provolatile, md5(p.prosrc) into definer, vol, body_md5
    from pg_proc p where p.oid = 'public.crm_deal_order_field(uuid)'::regprocedure;
  if not coalesce(definer, false) or vol is distinct from 's'
     or body_md5 is distinct from '81d0cd8f7ddf327bfd1c3a070afa6778' then
    raise exception 'drift: crm_deal_order_field is not the 20261203050000 body (md5 %)', body_md5;
  end if;
end
$guard$;

create or replace function private.crm_deal_visible(d uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, extensions
as $crm_deal_visible$
  select private.crm_user() and private.can_access_deal(d)
    and (select x.is_demo from public.deals x where x.id = d) = (select private.viewer_is_demo())
    and (private.crm_deal_scope_all()
    or (coalesce(private.me_role() = 'Sales Person', false) and exists (select 1 from public.deal_sales_people s where s.deal_id = d and s.sales_id = private.effective_uid()))) $crm_deal_visible$;

do $readback$
declare
  definer boolean;
  vol "char";
  conf text;
  owner_name text;
  body_md5 text;
begin
  select p.prosecdef, p.provolatile, coalesce(array_to_string(p.proconfig, ','), ''), r.rolname, md5(p.prosrc)
    into definer, vol, conf, owner_name, body_md5
  from pg_proc p
  join pg_roles r on r.oid = p.proowner
  where p.oid = 'private.crm_deal_visible(uuid)'::regprocedure;
  if not coalesce(definer, false) or vol is distinct from 's' or owner_name is distinct from 'postgres'
     or conf !~ 'search_path=' then
    raise exception 'readback: crm_deal_visible lost its security definer settings';
  end if;
  if body_md5 is distinct from '81e5020f9f5edf51f5513c7b288b0f9c' then
    raise exception 'readback: crm_deal_visible md5 %', body_md5;
  end if;
  select md5(p.prosrc) into body_md5 from pg_proc p
    where p.oid = 'private.rpc_crm_invited_meetings(text,uuid)'::regprocedure;
  if body_md5 is distinct from 'f61b1335966978c39a6efcb02a277685' then
    raise exception 'readback: invited meetings changed (md5 %)', body_md5;
  end if;
  select md5(p.prosrc) into body_md5 from pg_proc p where p.oid = 'public.crm_deal_one(uuid)'::regprocedure;
  if body_md5 is distinct from 'e887b316e71e7a15a979d0a30012ad18' then
    raise exception 'readback: crm_deal_one changed (md5 %)', body_md5;
  end if;
  select md5(p.prosrc) into body_md5 from pg_proc p where p.oid = 'public.crm_deal_order_field(uuid)'::regprocedure;
  if body_md5 is distinct from '81d0cd8f7ddf327bfd1c3a070afa6778' then
    raise exception 'readback: crm_deal_order_field changed (md5 %)', body_md5;
  end if;
end
$readback$;

commit;
