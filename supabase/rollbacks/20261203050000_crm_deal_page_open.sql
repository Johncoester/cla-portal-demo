-- Puts invited meetings back to the TEST body read on Dec 3 2026, and
-- removes the one-deal reads added for the deal page.
-- The invited-meetings body must still be the one this change installed.
begin;
set local lock_timeout = '3s';

do $guard$
declare
  body_md5 text;
begin
  if to_regprocedure('private.rpc_crm_invited_meetings(text,uuid)') is null then
    raise exception 'drift: private.rpc_crm_invited_meetings(text,uuid) is missing';
  end if;
  select md5(p.prosrc) into body_md5 from pg_proc p
    where p.oid = 'private.rpc_crm_invited_meetings(text,uuid)'::regprocedure;
  if body_md5 is distinct from 'f61b1335966978c39a6efcb02a277685' then
    raise exception 'drift: invited meetings is not the deal-page body (md5 %)', body_md5;
  end if;
  if to_regprocedure('public.crm_deal_one(uuid)') is null then
    raise exception 'drift: public.crm_deal_one(uuid) is missing';
  end if;
  if to_regprocedure('public.crm_deal_order_field(uuid)') is null then
    raise exception 'drift: public.crm_deal_order_field(uuid) is missing';
  end if;
end
$guard$;

create or replace function private.rpc_crm_invited_meetings(p_entity text, p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, extensions
as $rpc_crm_invited_meetings$
begin perform private.crm_need();
  if not exists (select 1 from public.crm_leads where p_entity = 'lead' and id = p_id union all select 1 from public.contacts where p_entity = 'contact' and id = p_id union all select 1 from public.crm_accounts where p_entity = 'account' and id = p_id union all select 1 from public.crm_opportunities where p_entity = 'opportunity' and id = p_id) then raise exception 'Record not found.' using errcode = 'P0002'; end if;
  return coalesce((select jsonb_agg(to_jsonb(a) || jsonb_build_object('hostName', coalesce(private.crm_name(a.host_id), '')) order by a.starts_at)
    from public.crm_activities a where a.kind = 'meeting' and (p_entity || ':' || p_id::text) = any (a.participants) and private.crm_entity_visible(a.entity, a.entity_id)), '[]'::jsonb); end $rpc_crm_invited_meetings$;

drop function if exists public.crm_deal_one(uuid);
drop function if exists public.crm_deal_order_field(uuid);

do $readback$
declare
  body_md5 text;
begin
  select md5(p.prosrc) into body_md5 from pg_proc p
    where p.oid = 'private.rpc_crm_invited_meetings(text,uuid)'::regprocedure;
  if body_md5 is distinct from '35b65ae63381bc1ee99410f362130939' then
    raise exception 'rollback readback: invited meetings md5 %', body_md5;
  end if;
  if to_regprocedure('public.crm_deal_one(uuid)') is not null then
    raise exception 'rollback readback: crm_deal_one is still there';
  end if;
  if to_regprocedure('public.crm_deal_order_field(uuid)') is not null then
    raise exception 'rollback readback: crm_deal_order_field is still there';
  end if;
end
$readback$;

commit;
