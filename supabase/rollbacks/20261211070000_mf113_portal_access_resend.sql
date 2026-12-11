-- Undo 20261211070000_mf113_portal_access_resend.sql. Queued or sent portal_access outbox rows are kept (they are the record).
begin;
set local lock_timeout = '3s';
drop function if exists public.resend_portal_access(uuid, uuid, text);
drop function if exists private.rpc_resend_portal_access(uuid, uuid, text);
drop function if exists private.portal_role_label(text);
drop index if exists public.outbox_portal_access_recent;
create or replace function private.outbox_sender_of(p_template text, p_sender uuid, p_deal uuid) returns uuid
language sql stable security definer set search_path = pg_catalog, public as $$
  select case when p_template in ('added_to_order', 'esign_request', 'esign_completed') and p_sender is not null then p_sender
              else (select d.processor_id from public.deals d where d.id = p_deal) end $$;
revoke all on function private.outbox_sender_of(text, uuid, uuid) from public, anon, authenticated;
commit;
