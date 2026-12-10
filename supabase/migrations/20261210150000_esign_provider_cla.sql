-- E-sign: allow the CLA provider value so Send for signature works (ESIGN-1 follow-up).
-- Source: John tested signing on TEST file MD-26-97260, Dec 10 2026, 11:52 AM ET. "Send for signature" on the buyer's ALTA
-- failed with: new row for relation "signature_requests" violates check constraint "signature_requests_provider_check".
--
-- Why: private.rpc_esign_request (20261209190000_esign_cla.sql) saves each request with provider 'cla'. On TEST the table
-- still has the older check, CHECK (provider = ANY (ARRAY['demo','docusign','dropbox_sign'])). 20261209190000 widened the
-- doc_kind, status and sha checks but never this one. The scratch databases CI uses (supabase/baseline/test_precondition.sql
-- and the stand-in in test/test-esign-sql.sh) never had this constraint, so the checks did not see it.
--
-- This file replaces the provider check with the same three values plus 'cla'. Nothing else changes: no function, policy,
-- grant or data. TEST only. Never production.
begin;
set local lock_timeout = '3s';

alter table public.signature_requests drop constraint if exists signature_requests_provider_check;
alter table public.signature_requests add constraint signature_requests_provider_check
  check (provider = any (array['demo'::text, 'docusign'::text, 'dropbox_sign'::text, 'cla'::text]));

commit;
