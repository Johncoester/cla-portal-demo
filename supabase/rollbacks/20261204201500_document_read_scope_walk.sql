-- Puts private.readable_document_ids() back to the MF-075 body (the full document walk for non-staff readers).
-- documents_select, document_reader_sees_all and every other object are not changed by either file.
-- TEST only. Never production.
begin;
set local lock_timeout = '3s';

do $guard$
declare src_md5 text;
begin
  select md5(p.prosrc) into src_md5 from pg_proc p where p.oid = 'private.readable_document_ids()'::regprocedure;
  if src_md5 is distinct from 'f20a8f2a31576f1332472fe699b84486' then
    raise exception 'rollback refused: readable_document_ids is not the scoped body from 20261204201500 (md5 %)', src_md5;
  end if;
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
  
$readable_document_ids$;

do $chk$
declare
  src_md5 text;
  cfg text[];
begin
  select md5(p.prosrc), p.proconfig into src_md5, cfg from pg_proc p where p.oid = 'private.readable_document_ids()'::regprocedure;
  if src_md5 is distinct from 'bca75c77ab9bde3926d8680d6e2ab03f' then
    raise exception 'self-check: readable_document_ids is not back to the MF-075 body (md5 %)', src_md5;
  end if;
  if not (cfg @> array['jit=off']) then
    raise exception 'self-check: readable_document_ids lost jit=off';
  end if;
  if coalesce((select p.proacl::text from pg_proc p where p.oid = 'private.readable_document_ids()'::regprocedure), '') is distinct from current_setting('cla.rdi_acl') then
    raise exception 'self-check: the privileges on readable_document_ids changed';
  end if;
end
$chk$;

commit;
