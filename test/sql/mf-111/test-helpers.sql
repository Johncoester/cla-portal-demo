-- Exact function bodies copied from TEST (aqcervntopidtcazcmlv) on Dec 2 2026, read only, for the MF-111 scratch Postgres test.
-- No data. The test creates its own fake tables and rows.

CREATE OR REPLACE FUNCTION private.deal_is_demo(p_deal uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
 SET jit TO 'off'
AS $function$
  select d.is_demo from public.deals d where d.id = p_deal
$function$;

CREATE OR REPLACE FUNCTION private.deal_role(d uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select case when private.me_role() is null then null when private.me_role() <> 'Outside user' then private.me_role() else private.file_role_of(private.effective_uid(), d) end $function$;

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

CREATE OR REPLACE FUNCTION private.file_roles_of(pid uuid, d uuid)
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select case
    when pr.role is null then '{}'::text[]
    when pr.role <> 'Outside user' then
      coalesce((
        select array_agg(q.r order by q.ord, array_position(array['Buyer Agent', 'Listing Agent', 'Client-Buyer', 'Client-Seller'], q.r))
        from (
          select pr.role as r, 0 as ord
          union all
          select x.role, 1
          from (
            select distinct p.role
            from public.deal_participants p
            join public.contacts c on c.id = p.contact_id
            where p.deal_id = d and c.profile_id = pid
              and p.role in ('Buyer Agent', 'Listing Agent', 'Client-Buyer', 'Client-Seller')
          ) x
        ) q
      ), array[pr.role])
    else case when cardinality(private.outside_roles(pid, d)) = 0
      then array['Outside user']::text[]
      else private.outside_roles(pid, d) end
  end
  from (select (select role from public.profiles where id = pid) as role) pr
$function$;

CREATE OR REPLACE FUNCTION private.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select coalesce((select is_admin from public.profiles where id = private.effective_uid() and status = 'active'), false) $function$;

CREATE OR REPLACE FUNCTION private.is_pure_buyer(d uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select private.effective_uid() is not null and not private.is_staffish() and private.person_pure_buyer(private.effective_uid(), d) $function$;

CREATE OR REPLACE FUNCTION private.is_view_only()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select coalesce(private.me_role() in ('Sales Person', 'Sales Team'), false) and not private.is_admin() $function$;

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

CREATE OR REPLACE FUNCTION private.notify(p_ids uuid[], p_kind text, p_deal uuid, p_title text, p_link text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  insert into public.notifications (profile_id, kind, deal_id, title, link)
  select distinct x, p_kind, p_deal, left(p_title, 200), coalesce(p_link, '') from unnest(p_ids) x join public.profiles p on p.id = x and p.status = 'active'
  where x is distinct from private.effective_uid() $function$;

CREATE OR REPLACE FUNCTION private.outside_roles(pid uuid, d uuid)
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select coalesce((
    select array_agg(x.role order by array_position(array['Buyer Agent', 'Listing Agent', 'Client-Buyer', 'Client-Seller'], x.role))
    from (
      select distinct p.role
      from public.deal_participants p
      join public.contacts c on c.id = p.contact_id
      where p.deal_id = d and c.profile_id = pid
        and p.role in ('Buyer Agent', 'Listing Agent', 'Client-Buyer', 'Client-Seller')
      union
      select unnest(private.linked_agent_roles(pid, d))
    ) x
  ), '{}'::text[])
$function$;

CREATE OR REPLACE FUNCTION private.rpc_create_thread(p_deal uuid, p_subject text, p_participants uuid[], p_body text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare tid uuid; pid uuid; members uuid[]; ok_sides boolean;
begin
  if not private.can_access_deal(p_deal) or private.is_view_only() then raise exception 'Not allowed'; end if;
  if coalesce(array_length(p_participants, 1), 0) = 0 then raise exception 'Pick at least one recipient on this order'; end if;
  if char_length(trim(coalesce(p_body, ''))) = 0 then raise exception 'Write a message first'; end if;
  members := array[private.effective_uid()];
  foreach pid in array p_participants loop
    if pid = private.effective_uid() then continue; end if;
    -- only people who are on this deal (or its processor)
    if not (exists (select 1 from public.deal_participants dp join public.contacts c on c.id = dp.contact_id where dp.deal_id = p_deal and c.profile_id = pid)
            or pid in (select private.deal_cla_staff(p_deal))) then continue; end if;
    if private.can_message(pid, p_deal) is not true then
      raise exception 'You can message CLA Title staff and people on your own side of this order only' using errcode = '42501'; end if;
    members := array_append(members, pid);
  end loop;
  if coalesce(array_length(members, 1), 0) < 2 then raise exception 'Pick at least one recipient on this order'; end if;
  -- CONNECT-7: a Lender on this file counts as buyer for conversation membership only when the
  -- viewer is staff or already buyer-side. The lender themselves keep person_side null, so they
  -- cannot start or join a buyer-side thread. private.one_side and private.person_side stay unchanged.
  select case when bool_or(s is null) then count(*) <= 1 else count(distinct s) <= 1 end
    into ok_sides
    from (
      select case
        when (private.is_staffish() or private.my_side(p_deal) = 'buyer')
         and exists (
          select 1 from public.deal_participants dp
          join public.contacts c on c.id = dp.contact_id
          where dp.deal_id = p_deal and c.profile_id = p and dp.role = 'Lender'
        ) then 'buyer'
        else private.person_side(p, p_deal)
      end as s
      from unnest(members) p
    ) x
    where s is distinct from 'staff';
  if not coalesce(ok_sides, true) then
    raise exception 'A conversation can include CLA Title staff and ONE side of the order, not both' using errcode = '42501'; end if;
  insert into public.threads (deal_id, subject, created_by) values (p_deal, left(coalesce(nullif(trim(p_subject), ''), 'New conversation'), 150), private.effective_uid()) returning id into tid;
  insert into public.thread_participants (thread_id, profile_id, last_read_at) select tid, m, case when m = private.effective_uid() then now() end from (select distinct unnest(members) m) z;
  insert into public.messages (thread_id, author_id, body) values (tid, private.effective_uid(), left(trim(p_body), 4000));
  return tid; end $function$;

CREATE OR REPLACE FUNCTION private.side_of(r text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select case r
    when 'Buyer Agent' then 'buyer'
    when 'Client-Buyer' then 'buyer'
    when 'Buyer Agent TC' then 'buyer'
    when 'Listing Agent' then 'seller'
    when 'Client-Seller' then 'seller'
    when 'Listing Agent TC' then 'seller'
  end
$function$;

CREATE OR REPLACE FUNCTION private.thread_has_non_wire(t uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select exists (select 1 from public.thread_participants tp join public.threads th on th.id = tp.thread_id
                 where tp.thread_id = t and not private.person_wire_allowed(tp.profile_id, th.deal_id)) $function$;

CREATE OR REPLACE FUNCTION private.trg_deal_processor()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare v_name text;
begin
  if new.processor_id is not distinct from old.processor_id then return new; end if;
  if new.processor_id is null then
    perform private.log_activity(new.id, 'deal.processor', 'deal', new.id, 'Processor unassigned');
    return new;
  end if;
  select coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), nullif(p.email, ''), 'a user')
    into v_name from public.profiles p where p.id = new.processor_id;
  perform private.log_activity(new.id, 'deal.processor', 'deal', new.id, 'Processor set to ' || coalesce(v_name, 'a user'));
  perform private.notify(array[new.processor_id], 'processor', new.id,
    'You are now the Processor on ' || coalesce(nullif(new.file_number, ''), 'an order'), '#/deals/' || new.id::text);
  return new;
end $function$;

CREATE OR REPLACE FUNCTION private.trg_processor_deal()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
begin
  if coalesce(current_setting('cla.processor_sync', true), '') = 'on' then return new; end if;
  if new.processor_id is not distinct from old.processor_id then return new; end if;
  perform private.apply_processor_party(new.id);
  return new;
end $function$;

CREATE OR REPLACE FUNCTION private.view_as_readonly()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
begin
  if private.is_viewing_as() then
    raise exception 'View as is read-only. Go back to your account to make changes.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $function$;

CREATE OR REPLACE FUNCTION private.viewer_is_demo()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select coalesce((select p.is_demo from public.profiles p where p.id = private.effective_uid() and p.status = 'active'), false)
$function$;

CREATE OR REPLACE FUNCTION private.wire_text(t text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select coalesce(t, '') ~* '\ywir(e|ed|ing)\y' and (coalesce(t, '') ~* '\y(routing|aba)\y' or coalesce(t, '') ~* '\yaccount[[:space:]]*(no\.?|number|num|#)'
    or coalesce(t, '') ~ '(^|[^0-9])[0-9]{9}([^0-9]|$)') $function$;

CREATE OR REPLACE FUNCTION public.create_thread(p_deal uuid, p_subject text, p_participants uuid[], p_body text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$ BEGIN RETURN private.rpc_create_thread(p_deal, p_subject, p_participants, p_body); END; $function$;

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

CREATE OR REPLACE FUNCTION private.can_message(pid uuid, d uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  -- Null-tolerant on purpose: private.thread_postable uses `not can_message(member)`, and
  -- NULL must not block a sideless member (lender, etc.) from replying in an existing thread.
  -- rpc_create_thread uses `is not true` so a sideless viewer still cannot start a new one.
  select private.is_staffish()
    or private.person_side(pid, d) = 'staff'
    or (private.my_side(d) in ('buyer', 'seller') and private.person_side(pid, d) = private.my_side(d))
    -- CONNECT-7: a buyer-side viewer may add a Lender on this file. Staff already pass is_staffish().
    -- This does not give the lender a side; private.person_side / my_side stay unchanged.
    or (
      private.my_side(d) = 'buyer'
      and exists (
        select 1
        from public.deal_participants dp
        join public.contacts c on c.id = dp.contact_id
        where dp.deal_id = d and c.profile_id = pid and dp.role = 'Lender'
      )
    )
$function$;

CREATE OR REPLACE FUNCTION private.deal_cla_staff(d uuid)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select x.pid from (
    select processor_id as pid from public.deals where id = d
    union select preprocessor_user_id from public.deals where id = d
    union select tc_user_id from public.deals where id = d
    union select sales_person_id from public.deals where id = d
    union select s.sales_id from public.deal_sales_people s where s.deal_id = d
    union select c.profile_id
      from public.deal_participants dp
      join public.contacts c on c.id = dp.contact_id
      where dp.deal_id = d
        and dp.role in ('Processor', 'Preprocessor', 'Sales Person', 'Sales Team', 'Transaction Coordinator')
    union
    select p.id
      from public.deal_participants dp
      join public.contacts c on c.id = dp.contact_id
      join public.profiles p on lower(p.email) = lower(btrim(c.email))
      where dp.deal_id = d
        and c.profile_id is null
        and btrim(coalesce(c.email, '')) <> ''
        and dp.role in ('Processor', 'Preprocessor')
        and p.status = 'active'
        and p.role in ('Processor', 'Preprocessor')
        and p.is_demo is not distinct from (select z.is_demo from public.deals z where z.id = d)
  ) x
  where x.pid is not null
$function$;

CREATE OR REPLACE FUNCTION private.file_role_of(pid uuid, d uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select case when pr.role is distinct from 'Outside user' then pr.role
    else coalesce((private.outside_roles(pid, d))[1], 'Outside user') end
  from (select (select role from public.profiles where id = pid) as role) pr
$function$;

CREATE OR REPLACE FUNCTION private.is_staffish()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select private.is_admin() or coalesce(private.me_role() in ('Processor', 'Preprocessor', 'Preprocessor', 'Sales Person', 'Sales Team', 'Transaction Coordinator', 'Admin', 'Super admin'), false) $function$;

CREATE OR REPLACE FUNCTION private.is_viewing_as()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select exists (
    select 1 from private.view_as_sessions s
    where s.actor_id = auth.uid() and s.stopped_at is null and s.expires_at > pg_catalog.now())
$function$;

CREATE OR REPLACE FUNCTION private.log_activity(p_deal uuid, p_action text, p_entity text, p_id uuid, p_detail text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  insert into public.activity_log (deal_id, actor_id, action, entity, entity_id, detail) values (p_deal, private.effective_uid(), p_action, p_entity, p_id, left(p_detail, 300)) $function$;

CREATE OR REPLACE FUNCTION private.message_readable(m uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select exists (
    select 1 from public.messages msg join public.threads th on th.id = msg.thread_id
    where msg.id = m and private.thread_member(th.id)
      and (not th.staff_coordinated or private.is_staffish() or msg.author_id = private.effective_uid()
           or private.person_side(msg.author_id, th.deal_id) = 'staff'
           or private.person_side(msg.author_id, th.deal_id) is not distinct from private.my_side(th.deal_id))) $function$;

CREATE OR REPLACE FUNCTION private.my_side(d uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select case when private.is_staffish() then 'staff' else private.person_side(private.effective_uid(), d) end $function$;

CREATE OR REPLACE FUNCTION private.person_pure_buyer(pid uuid, d uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select pid is not null and d is not null and coalesce(private.person_side(pid, d) <> 'staff', false)
     and 'Client-Buyer' = any (private.file_roles_of(pid, d)) and not (private.file_roles_of(pid, d) && array['Buyer Agent', 'Listing Agent']) $function$;

CREATE OR REPLACE FUNCTION private.person_side(pid uuid, d uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select case when (select role from public.profiles where id = pid) is distinct from 'Outside user' then 'staff'
    else (select case when count(distinct s) = 1 then max(s) end from (select private.side_of(r) s from unnest(private.file_roles_of(pid, d)) r) x where s is not null) end $function$;

CREATE OR REPLACE FUNCTION private.person_wire_allowed(pid uuid, d uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select exists (select 1 from public.profiles p where p.id = pid and p.status = 'active'
    and (p.role <> 'Outside user' or (d is not null and 'Client-Buyer' = any (private.file_roles_of(pid, d))))) $function$;

CREATE OR REPLACE FUNCTION private.reader_can_deal(p_deal uuid, p_uid uuid, p_role text, p_admin boolean, p_contact uuid, p_active boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
 SET jit TO 'off'
AS $function$
  select coalesce(p_active, false) and (
    coalesce(p_admin, false)
    or coalesce(p_role in ('Processor', 'Sales Team', 'Transaction Coordinator'), false)
    or (p_role = 'Preprocessor' and exists (
          select 1 from public.deals x where x.id = p_deal and x.is_demo is not distinct from coalesce((select pr.is_demo from public.profiles pr where pr.id = p_uid), false)))
    or (p_role in ('Sales Person', 'Sales Team') and exists (
          select 1 from public.deal_sales_people s where s.deal_id = p_deal and s.sales_id = p_uid))
    or exists (
          select 1 from public.deal_participants p
          where p.deal_id = p_deal and p.contact_id = p_contact)
    or cardinality(private.linked_agent_roles(p_uid, p_deal)) > 0
  )
$function$;

CREATE OR REPLACE FUNCTION private.reader_gate()
 RETURNS TABLE(uid uuid, role text, active boolean, is_admin boolean, staffish boolean, is_processor boolean, is_demo boolean, contact_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER ROWS 1
 SET search_path TO 'pg_catalog', 'public', 'extensions'
 SET jit TO 'off'
AS $function$
  select v.uid,
         case when p.status = 'active' then p.role else null end,
         coalesce(p.status = 'active' and p.role is not null, false),
         coalesce(p.status = 'active' and p.is_admin, false),
         coalesce(p.status = 'active' and (p.is_admin or p.role in (
           'Processor', 'Preprocessor', 'Sales Person', 'Sales Team',
           'Transaction Coordinator', 'Admin', 'Super admin')), false),
         coalesce(p.status = 'active' and (p.is_admin or p.role in ('Processor', 'Preprocessor')), false),
         coalesce(p.status = 'active' and p.is_demo, false),
         c.id
  from (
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
  ) v
  left join public.profiles p on p.id = v.uid
  left join public.contacts c on c.profile_id = v.uid
$function$;

CREATE OR REPLACE FUNCTION private.thread_member(t uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
 SET jit TO 'off'
AS $function$
  select exists (
    select 1
    from private.reader_gate() g
    join public.threads x on x.id = t
    where private.reader_can_deal(x.deal_id, g.uid, g.role, g.is_admin, g.contact_id, g.active)
      and (
        g.is_processor
        or coalesce(g.role = 'Transaction Coordinator', false)
        or exists (
          select 1 from public.thread_participants tp
          where tp.thread_id = t and tp.profile_id = g.uid
        )
      )
  )
$function$;

CREATE OR REPLACE FUNCTION private.thread_postable(t uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select private.is_staffish()
      or exists (select 1 from public.threads x where x.id = t and x.staff_coordinated
                 and exists (select 1 from public.thread_participants tp where tp.thread_id = t and tp.profile_id = private.effective_uid()))
      or not exists (select 1 from public.thread_participants tp join public.threads x on x.id = tp.thread_id
                     where tp.thread_id = t and tp.profile_id <> private.effective_uid() and not private.can_message(tp.profile_id, x.deal_id)) $function$;

CREATE OR REPLACE FUNCTION private.trg_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare d uuid; s text;
begin
  select deal_id, subject into d, s from public.threads where id = new.thread_id;
  perform private.notify(array(select profile_id from public.thread_participants where thread_id = new.thread_id), 'message', d, 'New message: ' || s, '#/deals/' || d || '/messages/' || new.thread_id);
  return new; end $function$;

CREATE OR REPLACE FUNCTION private.trg_message_log()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare d uuid; s text;
begin
  select t.deal_id, t.subject into d, s from public.threads t where t.id = new.thread_id;
  insert into public.activity_log (deal_id, actor_id, action, entity, entity_id, detail)
  values (d, coalesce(new.author_id, private.effective_uid()), 'message.posted', 'thread', new.thread_id,
          left('Message in: ' || coalesce(s, '(no subject)'), 300));
  return new;
end
$function$;

CREATE OR REPLACE FUNCTION private.trg_msg_wire()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
begin
  if private.wire_text(coalesce(new.body, '') || ' ' || coalesce(new.body_html, '')) and private.thread_has_non_wire(new.thread_id) then
    raise exception 'Wire instructions go to the buyer only (and CLA Title staff). Real estate agents never receive them.' using errcode = '42501'; end if;
  return new; end $function$;
