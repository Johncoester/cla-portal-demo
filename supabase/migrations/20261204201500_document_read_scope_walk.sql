-- DOCS-READABLE-IDS-TIMEOUT (Leader investigation, Dec 4 2026; tracker row 579): a person who is not
-- staff no longer pays for a walk over every document in the portal on each documents read.
--
-- Before: documents_select is "document_reader_sees_all() or id in (select private.readable_document_ids())".
-- For everyone except admins, Processors, Sales Team and Transaction Coordinators, readable_document_ids
-- built the role, folder, signature and sharing checks for ALL documents (5,208 on TEST), then the query
-- kept the few it asked for. A client reading the 22 documents of one file cost about 99,000 page reads and
-- 340 ms on a scratch copy at TEST volume (TEST itself: about 200,000 page reads and 416 ms for an outside
-- user on the 5,195-document file; 5-8 s under load).
-- After, three changes inside the function, all with the same result:
--  1. Scope. The first step ("one") keeps only documents the reader can possibly see. It uses the same
--     file-access test the function already applies near its end (the document has no file, or the reader is an
--     admin or a Processor, Sales Team or Transaction Coordinator, or a Preprocessor on a file of their demo
--     setting, or a participant on the file, or a Sales Person or Sales Team member on the file). That test now
--     also runs before the per-document checks, not only after them. "my_deals" is the reader's files (as a
--     participant contact or a sales person), read once.
--  2. The reader's roles on a file (role_deal: roles, one_role, viewer_side) depend only on the file, so they
--     are worked out once per file instead of once per document.
--  3. The uploader's side (uploader_side) depends only on the file and the uploader, so it is worked out once
--     per file and uploader instead of once per document. documents.uploaded_by is NOT NULL, so the join is
--     exact. A missing file (deal_id null) is joined through the all-zero uuid; the guard below refuses if a
--     deal with that id exists.
-- Every later step and the final "where" are unchanged. Only documents that the final "where" would remove
-- anyway are no longer walked.
-- Not changed: the documents_select policy text, document_reader_sees_all (staff fast path), document_readable,
-- the restrictive demo_scope policy, the insert/update policies, grants, signature and ownership of the function.
-- The function keeps its signature, STABLE, SECURITY DEFINER, ROWS 300, search_path and jit=off.
-- Stamp 20261204201500 sorts after TEST's newest applied file (20261204145628) and after the open pull
-- requests' files (20261204120000, 20261204193000). lock_timeout is 3 seconds. Not applied by this pull request.
-- TEST only, after merge and the CRM Bot's rule 27 review. Never production.
-- Rollback: supabase/rollbacks/20261204201500_document_read_scope_walk.sql
begin;
set local lock_timeout = '3s';

do $guard$
declare
  src_md5 text;
  qual text;
begin
  if to_regprocedure('private.readable_document_ids()') is null then
    raise exception 'drift: private.readable_document_ids() is missing';
  end if;
  select md5(p.prosrc) into src_md5 from pg_proc p where p.oid = 'private.readable_document_ids()'::regprocedure;
  if src_md5 is distinct from 'bca75c77ab9bde3926d8680d6e2ab03f' then
    raise exception 'drift: readable_document_ids is not the live MF-075 body (md5 %)', src_md5;
  end if;
  select pg_get_expr(pol.polqual, pol.polrelid) into qual
    from pg_policy pol where pol.polrelid = 'public.documents'::regclass and pol.polname = 'documents_select';
  if qual is null or position('document_reader_sees_all' in qual) = 0 or position('readable_document_ids' in qual) = 0 then
    raise exception 'drift: documents_select is not the staff fast path plus the full read (%)', qual;
  end if;
  if to_regclass('public.deal_participants') is null or to_regclass('public.deal_sales_people') is null then
    raise exception 'drift: deal_participants or deal_sales_people is missing';
  end if;
  if exists (select 1 from public.deals where id = '00000000-0000-0000-0000-000000000000'::uuid) then
    raise exception 'drift: a deal has the all-zero id, which the document read uses as its no-file key';
  end if;
  -- remember who may run the function; create or replace must not change it
  perform set_config('cla.rdi_acl', coalesce((select p.proacl::text from pg_proc p where p.oid = 'private.readable_document_ids()'::regprocedure), ''), true);
end
$guard$;

create or replace function private.readable_document_ids()
returns setof uuid
language sql
stable
security definer
rows 300
set search_path = pg_catalog, public, extensions
set jit = off
as $readable_document_ids$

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
  ),
  me as materialized (
    select v.uid,
           (select p.role from public.profiles p where p.id = v.uid and p.status = 'active') as active_role,
           (select p.role from public.profiles p where p.id = v.uid) as raw_role,
           coalesce((select p.is_admin from public.profiles p where p.id = v.uid and p.status = 'active'), false) as is_admin,
           (select c.id from public.contacts c where c.profile_id = v.uid) as contact_id
    from viewer v
  ),
  gate as materialized (
    select m.*,
           (m.active_role is not null) as active,
           (m.is_admin or coalesce(m.active_role in ('Processor', 'Preprocessor', 'Sales Person', 'Sales Team', 'Transaction Coordinator', 'Admin', 'Super admin'), false)) as staffish
    from me m
  ),
  my_deals as materialized (
    select p.deal_id
    from gate g
    join public.deal_participants p on p.contact_id = g.contact_id
    union
    select s.deal_id
    from gate g
    join public.deal_sales_people s on s.sales_id = g.uid
    where g.active_role in ('Sales Person', 'Sales Team')
  ),
  one as (
    select d.*
    from public.documents d
    cross join gate g
    where g.active
      and (
        d.deal_id is null
        or g.is_admin
        or coalesce(g.active_role in ('Processor', 'Sales Team', 'Transaction Coordinator'), false)
        or (g.active_role = 'Preprocessor' and exists (
              select 1 from public.deals x where x.id = d.deal_id and x.is_demo is not distinct from coalesce((select pr.is_demo from public.profiles pr where pr.id = g.uid), false)))
        or d.deal_id in (select md.deal_id from my_deals md)
      )
  ),
  deal_key as materialized (
    select distinct o.deal_id from one o
  ),
  role_deal as materialized (
    select coalesce(o.deal_id, '00000000-0000-0000-0000-000000000000'::uuid) as k, z.roles,
           z.one_role,
           case
             when g.raw_role is distinct from 'Outside user' then 'staff'
             else (
               select case when count(distinct s) = 1 then max(s) end
               from (
                 select case r
                          when 'Buyer Agent' then 'buyer'
                          when 'Client-Buyer' then 'buyer'
                          when 'Listing Agent' then 'seller'
                          when 'Client-Seller' then 'seller'
                        end as s
                 from unnest(z.roles) r
               ) q
               where s is not null
             )
           end as viewer_side
    from gate g
    cross join deal_key o
    cross join lateral (
      select
        case
          when g.active_role is null then '{}'::text[]
          when g.raw_role is null then '{}'::text[]
          when g.raw_role <> 'Outside user' then array[g.raw_role]::text[]
          else coalesce((
            select array_agg(x.role order by array_position(array['Buyer Agent', 'Listing Agent', 'Client-Buyer', 'Client-Seller'], x.role))
            from (
              select distinct p.role
              from public.deal_participants p
              join public.contacts c on c.id = p.contact_id
              where p.deal_id = o.deal_id
                and c.profile_id = g.uid
                and p.role in ('Buyer Agent', 'Listing Agent', 'Client-Buyer', 'Client-Seller')
            ) x
          ), array['Outside user']::text[])
        end as roles,
        case
          when g.active_role is null then null::text
          when g.active_role <> 'Outside user' then g.active_role
          else coalesce((
            select p.role
            from public.deal_participants p
            join public.contacts c on c.id = p.contact_id
            where p.deal_id = o.deal_id
              and c.profile_id = g.uid
              and p.role in ('Buyer Agent', 'Listing Agent', 'Client-Buyer', 'Client-Seller')
            order by array_position(array['Buyer Agent', 'Listing Agent', 'Client-Buyer', 'Client-Seller'], p.role)
            limit 1
          ), 'Outside user')
        end as one_role
    ) z
  ),
  role_row as (
    select o.id as doc_id, rd.roles, rd.one_role, rd.viewer_side
    from one o
    join role_deal rd on rd.k = coalesce(o.deal_id, '00000000-0000-0000-0000-000000000000'::uuid)
  ),
  uploader_side as materialized (
    select k.deal_id, k.uploaded_by,
           case
             when pr.role is distinct from 'Outside user' then 'staff'
             else (
               select case when count(distinct s) = 1 then max(s) end
               from (
                 select case ur
                          when 'Buyer Agent' then 'buyer'
                          when 'Client-Buyer' then 'buyer'
                          when 'Listing Agent' then 'seller'
                          when 'Client-Seller' then 'seller'
                        end as s
                 from unnest(
                   case
                     when pr.role is null then '{}'::text[]
                     when pr.role <> 'Outside user' then array[pr.role]::text[]
                     else coalesce((
                       select array_agg(x.role order by array_position(array['Buyer Agent', 'Listing Agent', 'Client-Buyer', 'Client-Seller'], x.role))
                       from (
                         select distinct p.role
                         from public.deal_participants p
                         join public.contacts c on c.id = p.contact_id
                         where p.deal_id = k.deal_id
                           and c.profile_id = k.uploaded_by
                           and p.role in ('Buyer Agent', 'Listing Agent', 'Client-Buyer', 'Client-Seller')
                       ) x
                     ), array['Outside user']::text[])
                   end
                 ) ur
               ) q
               where s is not null
             )
           end as side
    from (select distinct o.deal_id, o.uploaded_by from one o) k
    cross join lateral (select (select role from public.profiles where id = k.uploaded_by) as role) pr
  )
  select o.id
    from one o
    cross join gate g
    join role_row r on r.doc_id = o.id
    left join public.folders f on f.id = o.folder_id
    left join uploader_side up
      on coalesce(up.deal_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(o.deal_id, '00000000-0000-0000-0000-000000000000'::uuid)
     and up.uploaded_by = o.uploaded_by
    where g.active
      and (
        o.deal_id is null
        or (
          g.is_admin
          or coalesce(g.active_role in ('Processor', 'Sales Team', 'Transaction Coordinator'), false)
          or (g.active_role = 'Preprocessor' and exists (
                select 1 from public.deals x where x.id = o.deal_id and x.is_demo is not distinct from coalesce((select pr.is_demo from public.profiles pr where pr.id = g.uid), false)))
          or (g.active_role in ('Sales Person', 'Sales Team') and exists (
                select 1 from public.deal_sales_people s where s.deal_id = o.deal_id and s.sales_id = g.uid))
          or exists (
                select 1 from public.deal_participants p
                where p.deal_id = o.deal_id and p.contact_id = g.contact_id)
        )
      )
      and (
        o.folder_id is null
        or (
          f.id is not null
          and (not f.staff_only or g.staffish)
          and (
            f.scope = 'library'
            or g.is_admin
            or coalesce(g.active_role in ('Processor', 'Sales Team', 'Transaction Coordinator'), false)
            or (g.active_role = 'Preprocessor' and exists (
                  select 1 from public.deals x where x.id = f.deal_id and x.is_demo is not distinct from coalesce((select pr.is_demo from public.profiles pr where pr.id = g.uid), false)))
            or (g.active_role in ('Sales Person', 'Sales Team') and exists (
                  select 1 from public.deal_sales_people s where s.deal_id = f.deal_id and s.sales_id = g.uid))
            or exists (
                  select 1 from public.deal_participants p
                  where p.deal_id = f.deal_id and p.contact_id = g.contact_id)
          )
        )
      )
      and (
        not o.wire_instructions
        or o.uploaded_by = g.uid
        or g.staffish
        or (o.deal_id is not null and g.uid is not null and 'Client-Buyer' = any (r.roles))
      )
      and not (
        o.deal_id is not null
        and 'Buyer Agent' = any (r.roles)
        and not ('Client-Buyer' = any (r.roles))
        and not g.staffish
        and private.buyer_agent_blocked(o.title_doc_kind, o.name, o.doc_type, o.wire_instructions)
      )
      and case
        when o.deal_id is not null
         and o.uploaded_by is distinct from g.uid
         and g.uid is not null
         and not g.staffish
         and coalesce(r.viewer_side <> 'staff', false)
         and 'Client-Buyer' = any (r.roles)
         and not (r.roles && array['Buyer Agent', 'Listing Agent']::text[])
        then (o.shared_with_client and o.visibility <> 'staff')
          or (
            (
              o.uploaded_by = g.uid
              or up.side = 'staff'
              or exists (
                select 1
                from public.signature_requests req
                join public.signature_signers sig on sig.request_id = req.id
                where req.document_id = o.id and sig.profile_id = g.uid
              )
            )
            and (
              o.uploaded_by = g.uid
              or g.staffish
              or o.visibility = 'all'
              or (o.visibility in ('buyer', 'seller') and o.visibility = case r.one_role
                    when 'Buyer Agent' then 'buyer'
                    when 'Client-Buyer' then 'buyer'
                    when 'Listing Agent' then 'seller'
                    when 'Client-Seller' then 'seller'
                  end)
            )
          )
        when o.deal_id is not null
         and o.uploaded_by is distinct from g.uid
         and g.uid is not null
         and not g.staffish
         and coalesce(r.viewer_side <> 'staff', false)
         and 'Client-Seller' = any (r.roles)
         and not ('Client-Buyer' = any (r.roles))
         and not (r.roles && array['Buyer Agent', 'Listing Agent']::text[])
        then (o.shared_with_seller and o.visibility <> 'staff')
          or (
            (
              o.uploaded_by = g.uid
              or coalesce(up.side, '') in ('staff', 'seller')
              or exists (
                select 1
                from public.signature_requests req
                join public.signature_signers sig on sig.request_id = req.id
                where req.document_id = o.id and sig.profile_id = g.uid
              )
            )
            and (
              o.uploaded_by = g.uid
              or g.staffish
              or o.visibility = 'all'
              or (o.visibility in ('buyer', 'seller') and o.visibility = case r.one_role
                    when 'Buyer Agent' then 'buyer'
                    when 'Client-Buyer' then 'buyer'
                    when 'Listing Agent' then 'seller'
                    when 'Client-Seller' then 'seller'
                  end)
            )
          )
        else (
          o.uploaded_by = g.uid
          or g.staffish
          or o.visibility = 'all'
          or (o.visibility in ('buyer', 'seller') and o.visibility = case r.one_role
                when 'Buyer Agent' then 'buyer'
                when 'Client-Buyer' then 'buyer'
                when 'Listing Agent' then 'seller'
                when 'Client-Seller' then 'seller'
              end)
        )
        or (
          o.title_doc_kind = 'title_commitment'
          and o.deal_id is not null
          and 'Buyer Agent' = any (r.roles)
          and not g.staffish
          and not private.buyer_agent_blocked(o.title_doc_kind, o.name, o.doc_type, o.wire_instructions)
        )
      end
  
$readable_document_ids$;

-- self-checks
do $chk$
declare
  src_md5 text;
  cfg text[];
begin
  select md5(p.prosrc), p.proconfig into src_md5, cfg from pg_proc p where p.oid = 'private.readable_document_ids()'::regprocedure;
  if src_md5 is distinct from 'f20a8f2a31576f1332472fe699b84486' then
    raise exception 'self-check: readable_document_ids is not the scoped body (md5 %)', src_md5;
  end if;
  if not (cfg @> array['jit=off']) then
    raise exception 'self-check: readable_document_ids lost jit=off';
  end if;
  if not exists (select 1 from pg_proc p where p.oid = 'private.readable_document_ids()'::regprocedure
                  and p.prosecdef and p.provolatile = 's' and p.prorows = 300) then
    raise exception 'self-check: readable_document_ids is not stable security definer rows 300';
  end if;
  if coalesce((select p.proacl::text from pg_proc p where p.oid = 'private.readable_document_ids()'::regprocedure), '') is distinct from current_setting('cla.rdi_acl') then
    raise exception 'self-check: the privileges on readable_document_ids changed';
  end if;
end
$chk$;

commit;
