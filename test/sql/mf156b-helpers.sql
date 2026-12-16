-- MF-156b test fixture (copied from the MF-153 fixture): TEST columns of the tables (Dec 15 2026; no data) and the TEST bodies of the
-- private helpers (pg_get_functiondef, read-only, Dec 15 2026). Disposable local Postgres only. Refresh if these change on TEST.
create table public.profiles (id uuid, email text, first_name text, last_name text, phone text, role text, status text, created_at timestamp with time zone, is_admin boolean, removed_at timestamp with time zone, removed_by uuid, is_demo boolean, can_own_crm boolean);
create table public.contacts (id uuid, profile_id uuid, first_name text, last_name text, email text, phone text, company text, created_by uuid, created_at timestamp with time zone, contact_type text, crm_owner_id uuid, account_id uuid, crm_stage text, last_contacted_on date, tags text[], crm_notes text, crm_lead_id uuid, crm_archived_at timestamp with time zone, role_in_company text, title text, mobile text, assistant text, asst_phone text, agent_split numeric(5,2), license_no text, sales_volume_last_year numeric(16,2), deals_closed_last_year integer, zillow_url text, crm_street text, crm_city text, crm_state text, crm_zip text, crm_county text, links jsonb, modified_by uuid, modified_at timestamp with time zone, lead_source text, relationship_status text, custom jsonb, zillow_moved boolean, is_demo boolean, lender_role text);
create table public.deals (id uuid, file_number text, street text, city text, state text, zip text, transaction_type text, stage smallint, status text, open_date date, closing_date date, purchase_price numeric(14,2), loan_amount numeric(14,2), lender_name text, lender_contact text, lender_email text, lender_phone text, notes text, processor_id uuid, sales_person_id uuid, created_by uuid, created_at timestamp with time zone, scheduled_at timestamp without time zone, scheduled_location text, scheduled_note text, scheduled_by uuid, scheduled_confirmed_at timestamp with time zone, emd_amount numeric(14,2), emd_due_date date, county text, primary_residence text, first_time_buyer text, scheduled_office_id text, scheduled_by_role text, title_review_status text, loan_id_number text, loss_payee_name text, uses_mers boolean, funding_type text, first_payment_date date, interest_type text, loan_type text, contract_date date, listing_commission_pct numeric(8,4), listing_commission_amount numeric(14,2), buyer_commission_pct numeric(8,4), buyer_commission_amount numeric(14,2), seller_concessions numeric(14,2), emd_holder text, emd_received boolean, emd_received_date date, emd_received_amount numeric(14,2), alta_received boolean, alta_received_date date, alta_document_id uuid, preprocessor_user_id uuid, is_demo boolean, cla_representation text, tc_user_id uuid, closer_name text, closer_profile_id uuid, lender_address text, cpl_address text, cpl_same_as_lender boolean, mortgage_broker_name text, latitude double precision, longitude double precision, closing_time text, parcel_id text, financial jsonb, buyer_sign_status text, seller_sign_status text, buyer_signed_on date, seller_signed_on date, buyer_place_kind text, seller_place_kind text, buyer_office_id text, seller_office_id text, buyer_signing_date date, seller_signing_date date, buyer_signing_time text, seller_signing_time text, buyer_manual_street text, buyer_manual_city text, buyer_manual_state text, buyer_manual_zip text, seller_manual_street text, seller_manual_city text, seller_manual_state text, seller_manual_zip text, closing_manual_street text, closing_manual_city text, closing_manual_state text, closing_manual_zip text, lender_history jsonb, parcel_ids jsonb, disbursement_date date, mortgage_broker_contact text, mortgage_broker_phone text, mortgage_broker_email text, mortgage_broker_address text, sched_buyer_ask boolean, sched_buyer_date date, sched_buyer_time text, sched_buyer_place text, sched_buyer_office_id text, sched_buyer_office_name text, sched_buyer_street text, sched_buyer_city text, sched_buyer_state text, sched_buyer_zip text, sched_buyer_notes text, sched_buyer_ron boolean, sched_buyer_by text, sched_seller_ask boolean, sched_seller_date date, sched_seller_time text, sched_seller_place text, sched_seller_office_id text, sched_seller_office_name text, sched_seller_street text, sched_seller_city text, sched_seller_state text, sched_seller_zip text, sched_seller_notes text, sched_seller_ron boolean, sched_seller_by text, settlement_agent_name text, settlement_agent_profile_id uuid, settlement_agent_confirmed boolean, scheduling_processor_notes text, settlement_agent_phone text, settlement_agent_email text, seller_settlement_agent_name text, seller_settlement_agent_profile_id uuid, seller_settlement_agent_phone text, seller_settlement_agent_email text, seller_settlement_agent_confirmed boolean, milestones_done jsonb);
create table public.deal_participants (id uuid, deal_id uuid, contact_id uuid, role text, created_at timestamp with time zone, tc_only boolean);
create table public.deal_sales_people (deal_id uuid, sales_id uuid, added_by uuid, added_at timestamp with time zone);
create table public.documents (id uuid, deal_id uuid, name text, description text, mime_type text, size_bytes bigint, storage_path text, visibility text, uploaded_by uuid, created_at timestamp with time zone, folder_id uuid, doc_type text, wire_instructions boolean, shared_with_client boolean, shared_with_client_by uuid, shared_with_client_at timestamp with time zone, title_doc_kind text, title_generated boolean, shared_with_seller boolean, shared_with_seller_by uuid, shared_with_seller_at timestamp with time zone, final_policy boolean, policy_side text, email_attachment_key text);
create table public.folders (id uuid, scope text, deal_id uuid, name text, staff_only boolean, created_by uuid, created_at timestamp with time zone);
create table public.signature_requests (id uuid, deal_id uuid, document_id uuid, provider text, envelope_id text, message text, status text, requested_by uuid, requested_at timestamp with time zone, completed_at timestamp with time zone, doc_sha256 text, doc_kind text, alta_fingerprint text, lender_confirmed boolean, signed_document_id uuid, cancelled_at timestamp with time zone, cancelled_by uuid, signing_order boolean);
create table public.signature_signers (request_id uuid, profile_id uuid, role_label text, task_id uuid, status text, signed_at timestamp with time zone, typed_name text, certificate text, sign_order integer, is_guest boolean);
create table public.agent_tc_links (id uuid, agent_contact_id uuid, tc_contact_id uuid, created_by uuid, created_at timestamp with time zone);
create table private.view_as_sessions (actor_id uuid, target_id uuid, started_at timestamp with time zone, expires_at timestamp with time zone, stopped_at timestamp with time zone);
CREATE OR REPLACE FUNCTION private.can_access_deal(d uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select private.me_role() is not null and (
    private.is_admin() or private.me_role() in ('Processor', 'Sales Team', 'Transaction Coordinator')
    or (private.me_role() = 'Preprocessor' and exists (select 1 from public.deals x where x.id = d and x.is_demo is not distinct from private.viewer_is_demo()))
    or (private.me_role() in ('Sales Person', 'Sales Team') and exists (select 1 from public.deal_sales_people s where s.deal_id = d and s.sales_id = private.effective_uid()))
    or exists (select 1 from public.deal_participants p where p.deal_id = d and p.contact_id = private.my_contact_id())
    or cardinality(private.linked_agent_roles(private.effective_uid(), d)) > 0)
$function$;
CREATE OR REPLACE FUNCTION private.effective_uid()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare
  actor text;
  found uuid;
begin
  actor := coalesce(auth.uid()::text, '');
  if current_setting('cla.effective_uid_for', true) is not distinct from actor
     and current_setting('cla.effective_uid_for', true) is not null then
    return nullif(current_setting('cla.effective_uid', true), '')::uuid;
  end if;
  select coalesce(
    (select s.target_id
       from private.view_as_sessions s
       join public.profiles a on a.id = s.actor_id
      where s.actor_id = auth.uid()
        and a.role = 'Super admin' and a.is_admin and a.status = 'active'
        and s.stopped_at is null
        and s.expires_at > pg_catalog.now()),
    auth.uid())
  into found;
  perform set_config('cla.effective_uid_for', actor, true);
  perform set_config('cla.effective_uid', coalesce(found::text, ''), true);
  return found;
end
$function$;
CREATE OR REPLACE FUNCTION private.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select coalesce((select is_admin from public.profiles where id = private.effective_uid() and status = 'active'), false) $function$;
CREATE OR REPLACE FUNCTION private.linked_agent_roles(pid uuid, d uuid)
 RETURNS text[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
-- plpgsql keeps its query plan between calls. This runs once per file for every list of files and tasks.
begin
  return coalesce((
    select array_agg(s.role order by s.role)
    from (
      select p.role
      from public.agent_tc_links l
      join public.contacts tc on tc.id = l.tc_contact_id and tc.profile_id = pid
      join public.deal_participants p on p.deal_id = d and p.contact_id = l.agent_contact_id
      where p.role in ('Buyer Agent', 'Listing Agent')
      union
      select a.role
      from public.deal_participants x
      join public.contacts tc on tc.id = x.contact_id and tc.profile_id = pid
      join public.deal_participants a
        on a.deal_id = x.deal_id
       and a.role = case x.role when 'Buyer Agent TC' then 'Buyer Agent' else 'Listing Agent' end
      where x.deal_id = d and x.role in ('Buyer Agent TC', 'Listing Agent TC')
    ) s
    where exists (
      select 1 from public.profiles pr
      where pr.id = pid and pr.role = 'Outside user' and pr.status = 'active'
    )
  ), '{}'::text[]);
end
$function$;
CREATE OR REPLACE FUNCTION private.me_role()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select role from public.profiles where id = private.effective_uid() and status = 'active' $function$;
CREATE OR REPLACE FUNCTION private.my_contact_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select id from public.contacts where profile_id = private.effective_uid() $function$;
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
  
$function$;
CREATE OR REPLACE FUNCTION private.viewer_is_demo()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select coalesce((select p.is_demo from public.profiles p where p.id = private.effective_uid() and p.status = 'active'), false)
$function$;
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
-- MF-153 review fix: the per-document check the Documents sender read uses (TEST body, read-only copy, Dec 15 2026).
CREATE OR REPLACE FUNCTION private.document_readable(doc uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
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
    where d.id = doc
  ),
  role_row as (
    select z.roles,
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
  select exists (
    select 1
    from one o
    cross join gate g
    cross join role_row r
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
  )
$function$;
