-- PORTAL-DOC-READ-FAST-1: a staff member who can read every document skips the full
-- document walk on each documents read.
--
-- Before: documents_select is "id in (select private.readable_document_ids())". That
-- function walks every document in the portal (5,193 on TEST, about 100-145 ms for a
-- Super admin) even when the page asks for the 4 documents of one file.
-- After: documents_select first asks private.document_reader_sees_all(), once per query.
-- It is true only when the reader (the View-as person while a Super admin's View-as is on,
-- the same reader readable_document_ids uses) has an active profile and is an admin
-- (is_admin) or a Processor, Sales Team or Transaction Coordinator. For that reader
-- readable_document_ids already returns every document: every order passes the order
-- check, every folder passes the folder check (staff_only, any scope), wire documents
-- pass (staff), the buyer agent block and the client sharing rules do not apply (staff),
-- and documents.folder_id always points at a folder (foreign key). Everyone else (Admin
-- without is_admin, Preprocessor, Sales Person, outside users, inactive or unknown
-- people) still goes through readable_document_ids unchanged.
-- Not changed: readable_document_ids, document_readable, the restrictive demo_scope
-- policy (it still limits demo and real files), the insert and update policies, and
-- every other policy that calls readable_document_ids.
-- Stamp 20261204010000 sorts after TEST's newest applied file, 20261203235925.
-- lock_timeout is 3 seconds. Not applied by this pull request.
-- TEST only, after merge. Never production.
-- Rollback: supabase/rollbacks/20261204010000_document_read_staff_fast.sql
begin;
set local lock_timeout = '3s';

do $guard$
declare
  src_md5 text;
  qual_md5 text;
begin
  if to_regprocedure('private.readable_document_ids()') is null then
    raise exception 'drift: private.readable_document_ids() is missing';
  end if;
  select md5(p.prosrc) into src_md5 from pg_proc p where p.oid = 'private.readable_document_ids()'::regprocedure;
  if src_md5 is distinct from 'bca75c77ab9bde3926d8680d6e2ab03f' then
    raise exception 'drift: readable_document_ids is not the live MF-075 body (md5 %)', src_md5;
  end if;
  select md5(coalesce(pg_get_expr(pol.polqual, pol.polrelid), '')) into qual_md5
    from pg_policy pol where pol.polrelid = 'public.documents'::regclass and pol.polname = 'documents_select';
  if qual_md5 is distinct from '3d862e44706482ff308f043a887e8d0e' then
    raise exception 'drift: documents_select is not the set-based read (md5 %)', qual_md5;
  end if;
  if to_regprocedure('private.document_reader_sees_all()') is not null then
    raise exception 'drift: private.document_reader_sees_all() already exists';
  end if;
end
$guard$;

-- The reader is chosen exactly as in readable_document_ids (its "viewer" step).
create function private.document_reader_sees_all()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, extensions
as $document_reader_sees_all$
  with viewer as materialized (
    select coalesce(
      (select s.target_id
         from private.view_as_sessions s
         join public.profiles a on a.id = s.actor_id
        where s.actor_id = auth.uid()
          and a.role = 'Super admin' and a.is_admin and a.status = 'active'
          and s.stopped_at is null
          and s.expires_at > pg_catalog.now()),
      auth.uid()
    ) as uid
  )
  select coalesce((
    select p.is_admin or p.role in ('Processor', 'Sales Team', 'Transaction Coordinator')
      from viewer v
      join public.profiles p on p.id = v.uid
     where p.status = 'active'
  ), false)
$document_reader_sees_all$;

revoke all on function private.document_reader_sees_all() from public;
revoke all on function private.document_reader_sees_all() from anon;
grant execute on function private.document_reader_sees_all() to authenticated;

alter policy documents_select on public.documents
  using ((select private.document_reader_sees_all()) or (id in (select private.readable_document_ids())));

-- self-checks
do $chk$
declare q text;
begin
  select pg_get_expr(pol.polqual, pol.polrelid) into q
    from pg_policy pol where pol.polrelid = 'public.documents'::regclass and pol.polname = 'documents_select';
  if position('document_reader_sees_all' in q) = 0 or position('readable_document_ids' in q) = 0 then
    raise exception 'self-check: documents_select is not the fast path plus the full read (%)', q;
  end if;
  if has_function_privilege('anon', 'private.document_reader_sees_all()', 'execute') then
    raise exception 'self-check: anon can run document_reader_sees_all';
  end if;
  if not has_function_privilege('authenticated', 'private.document_reader_sees_all()', 'execute') then
    raise exception 'self-check: authenticated cannot run document_reader_sees_all';
  end if;
end
$chk$;

commit;
