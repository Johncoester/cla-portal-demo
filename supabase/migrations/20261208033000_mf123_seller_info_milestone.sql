-- MF-123 (Matt Landsberg, Portal Feedback Dec 6 2026): add Seller Info Received
-- to the Order Status milestone bar, after Buyer Info Received (new index 3).
-- Remaps stored deals.milestones_done length-10 arrays by inserting at index 3
-- (false, unless the file is Closed or all ten were true). Files with no saved
-- set and stage >= 3 get an explicit remapped set so Seller Info stays unchecked
-- (a bare stage bump would have marked it done under the inclusive backfill).
-- Closed files with no saved set stay null (all eleven derived as done) and, when
-- stage is 3 or higher, stage is bumped by one so the named step stays the same
-- (old last index 9 Disbursed Funds becomes 10).
-- rpc_tc_file_summaries is rewritten for 11 names; Schedule Closing dates move
-- to i = 4 and Closed disbursed dates to i = 10. The length-10 check constraint
-- becomes length 11.
-- Not applied by this pull request. TEST only, after merge and a rule 27 review.
-- Never production. Never reapply. No dry-run DDL on hosted TEST.
-- Rollback: supabase/rollbacks/20261208033000_mf123_seller_info_milestone.sql
-- Before-body: docs/specs/mf-123-seller-info-before.sql (md5 234a299df0e5fc85724eb86b455d2b27)

begin;
set local lock_timeout = '3s';
set local search_path = pg_catalog, public;

do $guard$
declare
  src_md5 text;
  cdef text;
  stage_cdef text;
  phase_src text;
  already boolean := false;
begin
  if to_regclass('public.deals') is null then
    raise exception 'drift: public.deals is missing';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'deals' and column_name = 'milestones_done'
  ) then
    raise exception 'drift: public.deals.milestones_done is missing';
  end if;
  if to_regprocedure('public.rpc_tc_file_summaries(uuid[])') is null then
    raise exception 'drift: public.rpc_tc_file_summaries(uuid[]) is missing';
  end if;

  select md5(p.prosrc) into src_md5
    from pg_proc p
    where p.oid = 'public.rpc_tc_file_summaries(uuid[])'::regprocedure;

  already := (src_md5 = '623d6b54c355d2d6952746c3a50535bd');

  if not already and src_md5 is distinct from '234a299df0e5fc85724eb86b455d2b27' then
    raise exception 'drift: public.rpc_tc_file_summaries is not the MF-068 body (md5 %)', coalesce(src_md5, 'missing');
  end if;

  select pg_get_constraintdef(oid) into cdef
    from pg_catalog.pg_constraint
    where conname = 'deals_milestones_done_shape' and conrelid = 'public.deals'::regclass;

  select pg_get_constraintdef(oid) into stage_cdef
    from pg_catalog.pg_constraint
    where conname = 'deals_stage_check' and conrelid = 'public.deals'::regclass;

  if already then
    if cdef is null or position('jsonb_array_length(milestones_done) = 11' in cdef) = 0 then
      raise exception 'readback: MF-123 function is present but deals_milestones_done_shape is not the length-11 check (%)', coalesce(cdef, 'missing');
    end if;
    if stage_cdef is null
       or (position('stage <= 10' in stage_cdef) = 0
           and position('stage between 0 and 10' in lower(stage_cdef)) = 0) then
      raise exception 'readback: MF-123 function is present but deals_stage_check is not 0..10 (%)', coalesce(stage_cdef, 'missing');
    end if;
  else
    if cdef is null or position('jsonb_array_length(milestones_done) = 10' in cdef) = 0 then
      raise exception 'drift: deals_milestones_done_shape is missing or not the length-10 check (%)', coalesce(cdef, 'missing');
    end if;
    if stage_cdef is null
       or (position('stage <= 9' in stage_cdef) = 0
           and position('stage between 0 and 9' in lower(stage_cdef)) = 0) then
      raise exception 'drift: deals_stage_check is missing or not the 0..9 check (%)', coalesce(stage_cdef, 'missing');
    end if;
  end if;

  if to_regprocedure('private.order_phase(integer, text)') is null then
    raise exception 'drift: private.order_phase(integer, text) is missing';
  end if;
  select p.prosrc into phase_src
    from pg_proc p
    where p.oid = 'private.order_phase(integer, text)'::regprocedure;
  if already then
    if position('p_stage >= 10' in coalesce(phase_src, '')) = 0 then
      raise exception 'readback: MF-123 function is present but private.order_phase is not the shifted body';
    end if;
  elsif position('p_stage >= 9' in coalesce(phase_src, '')) = 0 then
    raise exception 'drift: private.order_phase is not the pre-MF-123 body';
  end if;
end $guard$;

do $apply$
declare
  src_md5 text;
begin
  select md5(p.prosrc) into src_md5
    from pg_proc p
    where p.oid = 'public.rpc_tc_file_summaries(uuid[])'::regprocedure;
  if src_md5 = '623d6b54c355d2d6952746c3a50535bd' then
    return;
  end if;

  alter table public.deals drop constraint deals_milestones_done_shape;
  alter table public.deals drop constraint deals_stage_check;
  alter table public.deals add constraint deals_stage_check check (stage >= 0 and stage <= 10);

  alter table public.deals disable trigger deals_activity;

  -- Length-10 stored sets: insert at index 3.
  update public.deals d
  set milestones_done = (
    select jsonb_agg(elem order by n)
    from (
      select value as elem, ordinality::numeric as n
      from jsonb_array_elements(d.milestones_done) with ordinality
      where ordinality <= 3
      union all
      select to_jsonb(
        d.status = 'Closed'
        or not exists (
          select 1 from jsonb_array_elements(d.milestones_done) e
          where e is distinct from 'true'::jsonb
        )
      ), 3.5
      union all
      select value, ordinality::numeric
      from jsonb_array_elements(d.milestones_done) with ordinality
      where ordinality > 3
    ) s
  )
  where d.milestones_done is not null
    and jsonb_typeof(d.milestones_done) = 'array'
    and jsonb_array_length(d.milestones_done) = 10;

  -- Open files with no saved set that had already reached Schedule Closing or later:
  -- write the remapped derived set so Seller Info stays unchecked.
  update public.deals d
  set milestones_done = (
    select jsonb_agg(elem order by n)
    from (
      select to_jsonb(gs.i <= coalesce(d.stage, 0)) as elem, gs.i::numeric as n
      from generate_series(0, 9) as gs(i)
      where gs.i <= 2
      union all
      select to_jsonb(coalesce(d.stage, 0) >= 9), 2.5
      union all
      select to_jsonb(gs.i <= coalesce(d.stage, 0)), gs.i::numeric
      from generate_series(0, 9) as gs(i)
      where gs.i > 2
    ) s
  )
  where d.milestones_done is null
    and d.status is distinct from 'Closed'
    and coalesce(d.stage, 0) >= 3;

  -- Recompute stage from a remapped 11-length set (highest completed index, or 0).
  update public.deals d
  set stage = coalesce((
    select max(ordinality - 1)
    from jsonb_array_elements(d.milestones_done) with ordinality
    where value = 'true'::jsonb
  ), 0)
  where d.milestones_done is not null
    and jsonb_typeof(d.milestones_done) = 'array'
    and jsonb_array_length(d.milestones_done) = 11;

  -- Closed files with no saved set: keep null (all eleven derived as done) and
  -- bump stage so the named last step stays Disbursed Funds (9 -> 10).
  update public.deals
  set stage = coalesce(stage, 0) + 1
  where milestones_done is null
    and status = 'Closed'
    and coalesce(stage, 0) >= 3;

  alter table public.deals
    add constraint deals_milestones_done_shape check (
      milestones_done is null
      or (
        jsonb_typeof(milestones_done) = 'array'
        and jsonb_array_length(milestones_done) = 11
        and not jsonb_path_exists(milestones_done, '$[*] ? (@.type() != "boolean")')
      )
    );

  alter table public.deals enable trigger deals_activity;
end $apply$;

create or replace function public.rpc_tc_file_summaries(p_deal_ids uuid[])
returns table (deal_id uuid, milestones jsonb, emd_alta jsonb, outstanding integer, tasks jsonb)
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  select d.id,
    (
      select jsonb_agg(jsonb_build_object(
        'index', i,
        'name', (array['Opened','EMD Receipt','Buyer Info Received','Seller Info Received','Schedule Closing','Wire/Cash to Close Awareness','Processing','Buyer Final Doc Review','Closing Date','Funding auth','Disbursed Funds'])[i + 1],
        'state', case
          when coalesce((d.milestones_done ->> i)::boolean, i <= coalesce(d.stage, 0) or d.status = 'Closed') then 'done'
          else 'upcoming' end,
        'date', case
          when i = 0 then d.open_date
          when i = 4 then d.closing_date
          when i = 10 and d.status = 'Closed' then d.closing_date
          else null end
      ) order by i)
      from generate_series(0, 10) as i
    ),
    jsonb_build_object(
      'received', coalesce(d.emd_received, false),
      'receivedDate', d.emd_received_date,
      'receivedAmount', coalesce(d.emd_received_amount, d.emd_amount),
      'holder', coalesce(d.emd_holder, ''),
      'altaReceived', coalesce(d.alta_received, false),
      'altaReceivedDate', d.alta_received_date,
      'altaDocumentId', d.alta_document_id
    ),
    (
      select count(*)::integer from public.tasks t
      where t.deal_id = d.id and t.status in ('todo', 'in_progress', 'blocked')
    ),
    (
      select coalesce(jsonb_agg(to_jsonb(s) order by s."dueDate"), '[]'::jsonb)
      from (
        select t.id, t.title, t.status, t.due_date as "dueDate", t.kind, t.assigned_role as "assignedRole"
        from public.tasks t
        where t.deal_id = d.id and t.status in ('todo', 'in_progress', 'blocked')
        order by t.due_date nulls last, t.title
        limit 12
      ) s
    )
  from public.deals d
  where p_deal_ids is not null and d.id = any (p_deal_ids);
$$;

revoke all on function public.rpc_tc_file_summaries(uuid[]) from public, anon;
grant execute on function public.rpc_tc_file_summaries(uuid[]) to authenticated;


do $phase_guard$
declare
  src text;
begin
  if to_regprocedure('private.order_phase(integer, text)') is null then
    raise exception 'drift: private.order_phase(integer, text) is missing';
  end if;
  select p.prosrc into src
    from pg_proc p
    where p.oid = 'private.order_phase(integer, text)'::regprocedure;
  if position('p_stage >= 10' in src) > 0 then
    return;
  end if;
  if position('p_stage >= 9' in src) = 0 then
    raise exception 'drift: private.order_phase is not the pre-MF-123 body';
  end if;
end $phase_guard$;

create or replace function private.order_phase(p_stage integer, p_status text)
returns integer
language sql
immutable
set search_path = pg_catalog, public, extensions
as $$
  select case
    when p_status = 'Closed' then 3
    when p_stage >= 10 then 3
    when p_stage >= 8 then 2
    when p_stage >= 4 then 1
    else 0
  end
$$;

do $readback$
declare
  src_md5 text;
  cdef text;
  stage_cdef text;
  phase_src text;
  leftover integer;
begin
  select md5(p.prosrc) into src_md5
    from pg_proc p
    where p.oid = 'public.rpc_tc_file_summaries(uuid[])'::regprocedure;
  if src_md5 is distinct from '623d6b54c355d2d6952746c3a50535bd' then
    raise exception 'readback: rpc_tc_file_summaries is not the MF-123 body (md5 %)', coalesce(src_md5, 'missing');
  end if;
  if position('Seller Info Received' in (select p.prosrc from pg_proc p where p.oid = 'public.rpc_tc_file_summaries(uuid[])'::regprocedure)) = 0 then
    raise exception 'readback: rpc_tc_file_summaries is missing Seller Info Received';
  end if;
  select pg_get_constraintdef(oid) into cdef
    from pg_catalog.pg_constraint
    where conname = 'deals_milestones_done_shape' and conrelid = 'public.deals'::regclass;
  if cdef is null or position('jsonb_array_length(milestones_done) = 11' in cdef) = 0 then
    raise exception 'readback: deals_milestones_done_shape is not the length-11 check (%)', coalesce(cdef, 'missing');
  end if;
  select pg_get_constraintdef(oid) into stage_cdef
    from pg_catalog.pg_constraint
    where conname = 'deals_stage_check' and conrelid = 'public.deals'::regclass;
  if stage_cdef is null
     or (position('stage <= 10' in stage_cdef) = 0
         and position('stage between 0 and 10' in lower(stage_cdef)) = 0) then
    raise exception 'readback: deals_stage_check is not 0..10 (%)', coalesce(stage_cdef, 'missing');
  end if;
  select p.prosrc into phase_src
    from pg_proc p
    where p.oid = 'private.order_phase(integer, text)'::regprocedure;
  if position('p_stage >= 10' in coalesce(phase_src, '')) = 0
     or position('p_stage >= 9' in coalesce(phase_src, '')) > 0 then
    raise exception 'readback: private.order_phase is not the shifted MF-123 body';
  end if;
  select count(*) into leftover
    from public.deals
    where milestones_done is not null
      and jsonb_typeof(milestones_done) = 'array'
      and jsonb_array_length(milestones_done) = 10;
  if leftover > 0 then
    raise exception 'readback: % deals still have a length-10 milestones_done set', leftover;
  end if;
end $readback$;

commit;
