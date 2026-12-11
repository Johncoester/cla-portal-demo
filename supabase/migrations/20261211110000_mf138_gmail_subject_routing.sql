-- MF-138 (Matt Landsberg, confirmed Dec 9 2026 5:39 PM ET, Gmail 1a25cf69c1565146; tracker row 624): "Emails arriving in a Processor's
-- email with a CLA file number in the subject are also saved to that file's inbox so everyone on the file can see them."
-- Before: gmail-sync stored only messages in a Gmail thread that the portal already linked to a file (a reply to a portal email).
-- What this adds (both for the gmail-sync edge function only: service_role, never a signed-in person):
--   public.gmail_svc_subject_routing(p_profile)  true when the mailbox owner is an active Processor, Preprocessor or Admin. Sales,
--             TCs, agents and clients never have their mail routed by subject.
--   public.gmail_svc_files_by_number(p_profile, p_numbers)  the files whose file number is in the list (exact, upper case; at most 10
--             numbers), only for such a mailbox owner. The edge function saves the message with the existing public.gmail_svc_record,
--             which links the thread, so later replies on it follow it to the file.
-- Who sees the saved email: unchanged. public.deal_emails is read by CLA staff only (deal_emails_staff_select), never by agents or clients.
-- Rule 27: two new SECURITY DEFINER functions for the service role; gmail-sync changes (supabase/functions/_shared/gmail-handlers.mjs;
-- redeploy gmail-sync on TEST after merge). Review before merge. TEST only. Never production.
-- Apply once on TEST. A second run is refused. Undo: supabase/rollbacks/20261211110000_mf138_gmail_subject_routing.sql
begin;
set local lock_timeout = '3s';

do $chk$ begin
  if to_regprocedure('public.gmail_svc_record(jsonb)') is null or to_regclass('public.deals') is null or to_regclass('public.profiles') is null then
    raise exception 'drift: apply the Gmail phase 1 files first'; end if;
  if to_regprocedure('public.gmail_svc_subject_routing(uuid)') is not null then
    raise exception 'already applied: 20261211110000_mf138_gmail_subject_routing.sql'; end if;
end $chk$;

create function public.gmail_svc_subject_routing(p_profile uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $$
  select coalesce((select p.status = 'active' and (p.role in ('Processor', 'Preprocessor') or p.is_admin) from public.profiles p where p.id = p_profile), false) $$;

create function public.gmail_svc_files_by_number(p_profile uuid, p_numbers text[]) returns table (file_number text, deal_id uuid)
language sql stable security definer set search_path = pg_catalog, public as $$
  select d.file_number, d.id from public.deals d
   where public.gmail_svc_subject_routing(p_profile)
     and d.file_number = any (array(select upper(btrim(n)) from unnest(coalesce(p_numbers, '{}')) with ordinality as x(n, i) where i <= 10 and n is not null and n <> '')) $$;

do $$
declare f text;
begin
  foreach f in array array['gmail_svc_subject_routing(uuid)', 'gmail_svc_files_by_number(uuid,text[])'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

commit;
