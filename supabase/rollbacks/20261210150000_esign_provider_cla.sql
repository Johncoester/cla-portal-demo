-- Rollback for 20261210150000_esign_provider_cla.sql.
-- Puts back the provider check TEST had before it: CHECK (provider = ANY (ARRAY['demo','docusign','dropbox_sign'])).
--
-- If CLA signing requests were made in the meantime (provider 'cla'), adding the old check as a normal constraint would fail,
-- because Postgres checks every existing row. Those rows are signing records and must not be deleted. So the old check is
-- added NOT VALID: existing 'cla' rows stay as they are, and every new or changed row is still held to the old list
-- (a new CLA request is refused again, which is the state before the fix). When no 'cla' rows exist, it is validated.
-- TEST only. Never production.
begin;
set local lock_timeout = '3s';

alter table public.signature_requests drop constraint if exists signature_requests_provider_check;
alter table public.signature_requests add constraint signature_requests_provider_check
  check (provider = any (array['demo'::text, 'docusign'::text, 'dropbox_sign'::text])) not valid;

do $validate$
begin
  if not exists (select 1 from public.signature_requests where provider not in ('demo', 'docusign', 'dropbox_sign')) then
    alter table public.signature_requests validate constraint signature_requests_provider_check;
  end if;
end
$validate$;

commit;
