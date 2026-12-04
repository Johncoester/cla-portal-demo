-- Rollback for 20261204120000_crm_contact_list_fast.sql.
-- Puts private.rpc_crm_contact_list back to the exact body read from TEST on 2026-12-04
-- (md5 of pg_get_functiondef 7c9ff63a722a21f702e5f0ed30193cb1) and drops the five functions the migration added.
-- Refuses to run if any of them has been changed since the migration (md5 guard below).
-- Not applied here. The lead applies it, TEST only.
begin;
set local lock_timeout = '3s';

do $guard$
declare got text;
begin
  got := md5(pg_get_functiondef('private.rpc_crm_contact_list()'::regprocedure));
  if got is distinct from '2b1028c8a7ea89b3d49756bfdd8e8443' then raise exception 'drift: private.rpc_crm_contact_list() md5 %, expected 2b1028c8a7ea89b3d49756bfdd8e8443 (new list body from 20261204120000)', got; end if;
  got := md5(pg_get_functiondef('private.crm_contact_rows(uuid[])'::regprocedure));
  if got is distinct from '274e35e653ff507e044177dbf2e5bb3a' then raise exception 'drift: private.crm_contact_rows(uuid[]) md5 %, expected 274e35e653ff507e044177dbf2e5bb3a (row builder)', got; end if;
  got := md5(pg_get_functiondef('private.rpc_crm_contact_page(integer,integer,text,boolean)'::regprocedure));
  if got is distinct from '346917e659844eab9857dc949a914137' then raise exception 'drift: private.rpc_crm_contact_page(integer,integer,text,boolean) md5 %, expected 346917e659844eab9857dc949a914137 (paged list)', got; end if;
  got := md5(pg_get_functiondef('private.rpc_crm_contact_nav(uuid)'::regprocedure));
  if got is distinct from '6f8027356920bb91cf18655fa185d04f' then raise exception 'drift: private.rpc_crm_contact_nav(uuid) md5 %, expected 6f8027356920bb91cf18655fa185d04f (prev/next)', got; end if;
  got := md5(pg_get_functiondef('public.crm_contact_page(integer,integer,text,boolean)'::regprocedure));
  if got is distinct from '9f839fe19e406b393922f32af12401e3' then raise exception 'drift: public.crm_contact_page(integer,integer,text,boolean) md5 %, expected 9f839fe19e406b393922f32af12401e3 (paged wrapper)', got; end if;
  got := md5(pg_get_functiondef('public.crm_contact_nav(uuid)'::regprocedure));
  if got is distinct from '5229d46ec24c6b2565c39695c8de9efe' then raise exception 'drift: public.crm_contact_nav(uuid) md5 %, expected 5229d46ec24c6b2565c39695c8de9efe (nav wrapper)', got; end if;
  got := md5(pg_get_functiondef('public.crm_contact_list()'::regprocedure));
  if got is distinct from '591761963834214effc679e5b95aa5c4' then raise exception 'drift: public.crm_contact_list() md5 %, expected 591761963834214effc679e5b95aa5c4 (public list wrapper (never changed))', got; end if;
  got := md5(pg_get_functiondef('private.crm_contact_json(uuid)'::regprocedure));
  if got is distinct from '05fae98f628ef4d2a4cea3de4a31d73f' then raise exception 'drift: private.crm_contact_json(uuid) md5 %, expected 05fae98f628ef4d2a4cea3de4a31d73f (per-row builder (never changed))', got; end if;
end
$guard$;

CREATE OR REPLACE FUNCTION private.rpc_crm_contact_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
begin perform private.crm_need();
  return coalesce((select jsonb_agg(private.crm_contact_json(c.id)) from public.contacts c where private.crm_in_pool(c.id)), '[]'::jsonb); end $function$;

drop function public.crm_contact_page(integer, integer, text, boolean);
drop function public.crm_contact_nav(uuid);
drop function private.rpc_crm_contact_page(integer, integer, text, boolean);
drop function private.rpc_crm_contact_nav(uuid);
drop function private.crm_contact_rows(uuid[]);

do $readback$
declare got text;
begin
  got := md5(pg_get_functiondef('private.rpc_crm_contact_list()'::regprocedure));
  if got is distinct from '7c9ff63a722a21f702e5f0ed30193cb1' then raise exception 'rollback readback: rpc_crm_contact_list md5 %', got; end if;
  if to_regprocedure('private.crm_contact_rows(uuid[])') is not null
     or to_regprocedure('private.rpc_crm_contact_page(integer,integer,text,boolean)') is not null
     or to_regprocedure('private.rpc_crm_contact_nav(uuid)') is not null
     or to_regprocedure('public.crm_contact_page(integer,integer,text,boolean)') is not null
     or to_regprocedure('public.crm_contact_nav(uuid)') is not null then
    raise exception 'rollback readback: a migration function is still installed'; end if;
  if not has_function_privilege('authenticated', 'private.rpc_crm_contact_list()', 'execute')
     or not has_function_privilege('authenticated', 'public.crm_contact_list()', 'execute') then
    raise exception 'rollback readback: authenticated cannot execute the list'; end if;
end
$readback$;

commit;
