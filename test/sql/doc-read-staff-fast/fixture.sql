-- Throwaway local schema for PORTAL-DOC-READ-FAST-1. Not a hosted migration. Fake data only.
-- Tables keep only the columns the document read rule uses (types as on TEST, Dec 3 2026).
-- private.readable_document_ids() and private.buyer_agent_blocked() are the live TEST bodies
-- (readable_document_ids prosrc md5 bca75c77ab9bde3926d8680d6e2ab03f). Volume matches TEST:
-- 241 orders, 5,193 documents (316 in folders), 172 folders.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
end $$;
create schema if not exists auth;
create schema if not exists extensions;
create schema if not exists private;
grant usage on schema auth, private, public to authenticated, anon;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create table public.profiles (id uuid primary key, role text not null, status text not null default 'active',
  created_at timestamptz not null default now(), is_admin boolean not null default false, is_demo boolean not null default false);
create table public.contacts (id uuid primary key default gen_random_uuid(), profile_id uuid, created_at timestamptz not null default now(), is_demo boolean not null default false);
create table public.deals (id uuid primary key default gen_random_uuid(), status text not null default 'Open', created_at timestamptz not null default now(), is_demo boolean not null default false);
create table public.deal_participants (id uuid primary key default gen_random_uuid(), deal_id uuid not null references public.deals(id), contact_id uuid not null references public.contacts(id), role text not null, created_at timestamptz not null default now());
create table public.deal_sales_people (deal_id uuid not null references public.deals(id), sales_id uuid not null references public.profiles(id));
create table public.folders (id uuid primary key default gen_random_uuid(), scope text not null, deal_id uuid references public.deals(id), name text not null, staff_only boolean not null default false, created_at timestamptz not null default now());
create table public.documents (id uuid primary key default gen_random_uuid(), deal_id uuid references public.deals(id), name text not null, visibility text not null default 'all',
  uploaded_by uuid not null references public.profiles(id), created_at timestamptz not null default now(), folder_id uuid references public.folders(id), doc_type text not null default '',
  wire_instructions boolean not null default false, shared_with_client boolean not null default false, title_doc_kind text, shared_with_seller boolean not null default false);
create index idx_docs_deal on public.documents (deal_id);
create table public.signature_requests (id uuid primary key default gen_random_uuid(), deal_id uuid not null references public.deals(id), document_id uuid not null references public.documents(id), status text not null default 'requested');
create table public.signature_signers (request_id uuid not null references public.signature_requests(id), profile_id uuid not null references public.profiles(id), status text not null default 'requested');
create table private.view_as_sessions (actor_id uuid not null, target_id uuid not null, expires_at timestamptz not null, stopped_at timestamptz);

CREATE OR REPLACE FUNCTION private.buyer_agent_blocked(kind text, doc_name text, doc_type text, wire boolean)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select coalesce(wire, false)
    or coalesce(kind, '') in ('curative_lien', 'entity_document', 'prelim_cd', 'title_package', 'cpl', 'lien_certificate')
    or coalesce(doc_name, '') ~* 'payoff|cash[[:space:]-]*to[[:space:]-]*close|wire[[:space:]._-]*(instruction|info|details)'
    or coalesce(doc_type, '') ~* 'payoff|cash[[:space:]-]*to[[:space:]-]*close' $function$;

CREATE OR REPLACE FUNCTION private.readable_document_ids()
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER ROWS 300
 SET search_path TO 'pg_catalog', 'public', 'extensions'
 SET jit TO 'off'
AS $function$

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
  one as (
    select d.*
    from public.documents d
  ),
  role_row as (
    select o.id as doc_id, z.roles,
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
    cross join one o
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
  )
  select o.id
    from one o
    cross join gate g
    join role_row r on r.doc_id = o.id
    left join public.folders f on f.id = o.folder_id
    left join lateral (
      select case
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
                           where p.deal_id = o.deal_id
                             and c.profile_id = o.uploaded_by
                             and p.role in ('Buyer Agent', 'Listing Agent', 'Client-Buyer', 'Client-Seller')
                         ) x
                       ), array['Outside user']::text[])
                     end
                   ) ur
                 ) q
                 where s is not null
               )
             end as side
      from (select (select role from public.profiles where id = o.uploaded_by) as role) pr
    ) up on true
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
  
$function$;

alter table public.documents enable row level security;
create policy documents_select on public.documents for select to authenticated using (id in (select private.readable_document_ids()));
grant select on all tables in schema public to authenticated;

-- Viewers: every role, inactive and unknown people, outside users on and off files, and View-as.
create table public.viewer_case (id uuid primary key, label text not null);
insert into public.profiles (id, role, status, is_admin, is_demo) values
  ('10000000-0000-4000-8000-000000000001', 'Super admin', 'active', true, false),
  ('10000000-0000-4000-8000-000000000002', 'Admin', 'active', true, false),
  ('10000000-0000-4000-8000-000000000003', 'Admin', 'active', false, false),
  ('10000000-0000-4000-8000-000000000004', 'Processor', 'active', false, false),
  ('10000000-0000-4000-8000-000000000005', 'Processor', 'inactive', false, false),
  ('10000000-0000-4000-8000-000000000006', 'Preprocessor', 'active', false, false),
  ('10000000-0000-4000-8000-000000000007', 'Preprocessor', 'active', false, true),
  ('10000000-0000-4000-8000-000000000008', 'Sales Person', 'active', false, false),
  ('10000000-0000-4000-8000-000000000009', 'Sales Team', 'active', false, false),
  ('10000000-0000-4000-8000-00000000000a', 'Transaction Coordinator', 'active', false, false),
  ('10000000-0000-4000-8000-00000000000b', 'Transaction Coordinator', 'invited', false, false),
  ('10000000-0000-4000-8000-00000000000c', 'Super admin', 'inactive', true, false),
  ('10000000-0000-4000-8000-00000000000d', 'Outside user', 'active', false, false),
  ('10000000-0000-4000-8000-00000000000e', 'Outside user', 'active', false, false),
  ('10000000-0000-4000-8000-00000000000f', 'Outside user', 'active', false, false),
  ('10000000-0000-4000-8000-000000000010', 'Outside user', 'active', false, false),
  ('10000000-0000-4000-8000-000000000011', 'Outside user', 'active', false, false),
  ('10000000-0000-4000-8000-000000000012', 'Outside user', 'active', false, false),
  ('10000000-0000-4000-8000-000000000013', 'Super admin', 'active', true, false),
  ('10000000-0000-4000-8000-000000000014', 'Super admin', 'active', true, false),
  ('10000000-0000-4000-8000-000000000015', 'Super admin', 'active', true, false),
  ('10000000-0000-4000-8000-000000000016', 'Super admin', 'active', true, false),
  ('10000000-0000-4000-8000-000000000017', 'Super admin', 'active', false, false),
  ('10000000-0000-4000-8000-000000000018', 'Super admin', 'active', true, false),
  ('10000000-0000-4000-8000-000000000019', 'Processor', 'active', true, false),
  ('10000000-0000-4000-8000-00000000001a', 'Outside user', 'inactive', false, false),
  ('10000000-0000-4000-8000-00000000001b', 'Sales Team', 'active', false, true);
insert into public.viewer_case (id, label) values
  ('10000000-0000-4000-8000-000000000001', 'Super admin'),
  ('10000000-0000-4000-8000-000000000002', 'Admin with is_admin'),
  ('10000000-0000-4000-8000-000000000003', 'Admin without is_admin'),
  ('10000000-0000-4000-8000-000000000004', 'Processor'),
  ('10000000-0000-4000-8000-000000000005', 'Processor inactive'),
  ('10000000-0000-4000-8000-000000000006', 'Preprocessor'),
  ('10000000-0000-4000-8000-000000000007', 'Preprocessor demo'),
  ('10000000-0000-4000-8000-000000000008', 'Sales Person'),
  ('10000000-0000-4000-8000-000000000009', 'Sales Team'),
  ('10000000-0000-4000-8000-00000000000a', 'Transaction Coordinator'),
  ('10000000-0000-4000-8000-00000000000b', 'Transaction Coordinator invited'),
  ('10000000-0000-4000-8000-00000000000c', 'Super admin inactive'),
  ('10000000-0000-4000-8000-00000000000d', 'Client-Buyer'),
  ('10000000-0000-4000-8000-00000000000e', 'Client-Seller'),
  ('10000000-0000-4000-8000-00000000000f', 'Buyer Agent'),
  ('10000000-0000-4000-8000-000000000010', 'Listing Agent'),
  ('10000000-0000-4000-8000-000000000011', 'Buyer Agent and Client-Buyer'),
  ('10000000-0000-4000-8000-000000000012', 'Outside user on no file'),
  ('10000000-0000-4000-8000-000000000013', 'Super admin viewing as Client-Buyer'),
  ('10000000-0000-4000-8000-000000000014', 'Super admin viewing as Processor'),
  ('10000000-0000-4000-8000-000000000015', 'Super admin with an expired View-as of Client-Buyer'),
  ('10000000-0000-4000-8000-000000000016', 'Super admin with a stopped View-as of Client-Buyer'),
  ('10000000-0000-4000-8000-000000000017', 'Super admin without is_admin viewing as Client-Buyer'),
  ('10000000-0000-4000-8000-000000000018', 'Super admin viewing as an inactive Processor'),
  ('10000000-0000-4000-8000-000000000019', 'Processor with is_admin'),
  ('10000000-0000-4000-8000-00000000001a', 'Outside user inactive'),
  ('10000000-0000-4000-8000-00000000001b', 'Sales Team demo'),
  ('10000000-0000-4000-8000-0000000000ff', 'Unknown person (no profile)');
insert into private.view_as_sessions (actor_id, target_id, expires_at, stopped_at) values
  ('10000000-0000-4000-8000-000000000013', '10000000-0000-4000-8000-00000000000d', now() + interval '1 hour', null),
  ('10000000-0000-4000-8000-000000000014', '10000000-0000-4000-8000-000000000004', now() + interval '1 hour', null),
  ('10000000-0000-4000-8000-000000000015', '10000000-0000-4000-8000-00000000000d', now() - interval '1 minute', null),
  ('10000000-0000-4000-8000-000000000016', '10000000-0000-4000-8000-00000000000d', now() + interval '1 hour', now() - interval '1 minute'),
  ('10000000-0000-4000-8000-000000000017', '10000000-0000-4000-8000-00000000000d', now() + interval '1 hour', null),
  ('10000000-0000-4000-8000-000000000018', '10000000-0000-4000-8000-000000000005', now() + interval '1 hour', null),
  ('10000000-0000-4000-8000-00000000000c', '10000000-0000-4000-8000-000000000004', now() + interval '1 hour', null),
  ('10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-00000000000d', now() + interval '1 hour', null);

-- 241 orders, 10 of them demo files.
insert into public.deals (id, is_demo)
select ('20000000-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid, i > 231 from generate_series(1, 241) i;
-- uploaders: staff, the clients and agents themselves
insert into public.contacts (id, profile_id) values
  ('30000000-0000-4000-8000-00000000000d', '10000000-0000-4000-8000-00000000000d'),
  ('30000000-0000-4000-8000-00000000000e', '10000000-0000-4000-8000-00000000000e'),
  ('30000000-0000-4000-8000-00000000000f', '10000000-0000-4000-8000-00000000000f'),
  ('30000000-0000-4000-8000-000000000010', '10000000-0000-4000-8000-000000000010'),
  ('30000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000011'),
  ('30000000-0000-4000-8000-000000000012', '10000000-0000-4000-8000-000000000012'),
  ('30000000-0000-4000-8000-00000000001a', '10000000-0000-4000-8000-00000000001a');
insert into public.contacts (profile_id) select null from generate_series(1, 1200);
-- outside people on files 1-40 (several on the same files, the agent+client person on both sides)
insert into public.deal_participants (deal_id, contact_id, role)
select ('20000000-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid, c::uuid, r
from generate_series(1, 40) i,
  (values ('30000000-0000-4000-8000-00000000000d', 'Client-Buyer'), ('30000000-0000-4000-8000-00000000000e', 'Client-Seller'),
          ('30000000-0000-4000-8000-00000000000f', 'Buyer Agent'), ('30000000-0000-4000-8000-000000000010', 'Listing Agent'),
          ('30000000-0000-4000-8000-000000000011', 'Buyer Agent'), ('30000000-0000-4000-8000-000000000011', 'Client-Buyer'),
          ('30000000-0000-4000-8000-00000000001a', 'Client-Buyer')) v(c, r)
where i % 3 <> 0 or r <> 'Client-Seller';
insert into public.deal_sales_people (deal_id, sales_id)
select ('20000000-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid, '10000000-0000-4000-8000-000000000008' from generate_series(1, 241, 7) i;
-- 172 folders: deal folders (some staff only) and library folders
insert into public.folders (id, scope, deal_id, name, staff_only)
select ('40000000-0000-4000-8000-' || lpad(to_hex(i), 12, '0'))::uuid,
       case when i <= 150 then 'deal' else 'library' end,
       case when i <= 150 then ('20000000-0000-4000-8000-' || lpad(to_hex((i % 60) + 1), 12, '0'))::uuid end,
       'Folder ' || i, i % 4 = 0
from generate_series(1, 172) i;
-- 5,193 documents across the orders, 316 of them in folders, a few with no order, every sharing variant
insert into public.documents (deal_id, name, visibility, uploaded_by, folder_id, doc_type, wire_instructions, shared_with_client, title_doc_kind, shared_with_seller)
select case when i % 400 = 0 then null else ('20000000-0000-4000-8000-' || lpad(to_hex((i % 241) + 1), 12, '0'))::uuid end,
       case i % 9 when 0 then 'Payoff statement ' || i when 1 then 'Wire instructions ' || i else 'Document ' || i || '.pdf' end,
       (array['all', 'staff', 'buyer', 'seller'])[(i % 4) + 1],
       (array['10000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-00000000000d', '10000000-0000-4000-8000-00000000000e',
              '10000000-0000-4000-8000-00000000000f', '10000000-0000-4000-8000-000000000010', '10000000-0000-4000-8000-000000000001'])[(i % 6) + 1]::uuid,
       case when i % 16 = 0 and i <= 5056 then ('40000000-0000-4000-8000-' || lpad(to_hex((i / 16 % 172) + 1), 12, '0'))::uuid end,
       case i % 7 when 0 then 'Cash to close' else '' end,
       i % 11 = 0,
       i % 3 = 0,
       (array[null, 'title_commitment', 'cpl', 'prelim_cd', null])[(i % 5) + 1],
       i % 5 = 0
from generate_series(1, 5193) i;
insert into public.signature_requests (deal_id, document_id)
select d.deal_id, d.id from public.documents d where d.deal_id is not null and d.name like 'Document 1%' and d.uploaded_by <> '10000000-0000-4000-8000-00000000000d' limit 60;
insert into public.signature_signers (request_id, profile_id)
select r.id, '10000000-0000-4000-8000-00000000000d' from public.signature_requests r;
analyze;
