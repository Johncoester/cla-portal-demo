-- Puts documents_select back to the set-based read only and drops the staff fast path.
-- readable_document_ids is not changed by either file.
-- TEST only. Never production.
begin;
set local lock_timeout = '3s';

do $guard$
declare q text;
begin
  select pg_get_expr(pol.polqual, pol.polrelid) into q
    from pg_policy pol where pol.polrelid = 'public.documents'::regclass and pol.polname = 'documents_select';
  if q is null or position('document_reader_sees_all' in q) = 0 then
    raise exception 'rollback refused: documents_select does not use the staff fast path (%)', q;
  end if;
end
$guard$;

alter policy documents_select on public.documents
  using (id in (select private.readable_document_ids()));
drop function private.document_reader_sees_all();

do $chk$
declare qual_md5 text;
begin
  select md5(coalesce(pg_get_expr(pol.polqual, pol.polrelid), '')) into qual_md5
    from pg_policy pol where pol.polrelid = 'public.documents'::regclass and pol.polname = 'documents_select';
  if qual_md5 is distinct from '3d862e44706482ff308f043a887e8d0e' then
    raise exception 'self-check: documents_select is not back to the set-based read (md5 %)', qual_md5;
  end if;
end
$chk$;

commit;
