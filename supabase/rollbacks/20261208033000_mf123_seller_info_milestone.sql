-- Undo MF-123. Restores the MF-068 rpc_tc_file_summaries body and the length-10
-- deals_milestones_done_shape check. Length-11 stored sets drop index 3 (Seller
-- Info Received). Stage is then the highest remaining completed index, or 0.
-- A remapped set that matches the inclusive stage backfill is returned to NULL.
-- Closed files with no saved set and stage >= 4 have stage decreased by one
-- (10 -> 9 for Disbursed Funds). lock_timeout is 3 seconds.
-- Not applied by this pull request.

begin;
set local lock_timeout = '3s';
set local search_path = pg_catalog, public;

do $guard$
declare
  src_md5 text;
begin
  if to_regprocedure('public.rpc_tc_file_summaries(uuid[])') is null then
    raise exception 'drift: public.rpc_tc_file_summaries(uuid[]) is missing';
  end if;
  select md5(p.prosrc) into src_md5
    from pg_proc p
    where p.oid = 'public.rpc_tc_file_summaries(uuid[])'::regprocedure;
  if src_md5 is distinct from '623d6b54c355d2d6952746c3a50535bd' and src_md5 is distinct from '234a299df0e5fc85724eb86b455d2b27' then
    raise exception 'drift: public.rpc_tc_file_summaries is not the MF-123 or MF-068 body (md5 %)', coalesce(src_md5, 'missing');
  end if;
end $guard$;

do $apply$
declare
  src_md5 text;
begin
  select md5(p.prosrc) into src_md5
    from pg_proc p
    where p.oid = 'public.rpc_tc_file_summaries(uuid[])'::regprocedure;
  if src_md5 = '234a299df0e5fc85724eb86b455d2b27' then
    return;
  end if;

  alter table public.deals drop constraint if exists deals_milestones_done_shape;
  alter table public.deals drop constraint deals_stage_check;

  alter table public.deals disable trigger deals_activity;

  update public.deals d
  set milestones_done = (
    select jsonb_agg(value order by ordinality)
    from jsonb_array_elements(d.milestones_done) with ordinality
    where ordinality <> 4
  )
  where d.milestones_done is not null
    and jsonb_typeof(d.milestones_done) = 'array'
    and jsonb_array_length(d.milestones_done) = 11;

  update public.deals d
  set stage = coalesce((
    select max(ordinality - 1)
    from jsonb_array_elements(d.milestones_done) with ordinality
    where value = 'true'::jsonb
  ), 0)
  where d.milestones_done is not null
    and jsonb_typeof(d.milestones_done) = 'array'
    and jsonb_array_length(d.milestones_done) = 10;

  update public.deals d
  set milestones_done = null
  where d.milestones_done is not null
    and d.status is distinct from 'Closed'
    and jsonb_array_length(d.milestones_done) = 10
    and d.milestones_done = (select jsonb_agg(to_jsonb(gs.i <= coalesce(d.stage, 0)) order by gs.i) from generate_series(0, 9) gs(i));

  update public.deals
  set stage = coalesce(stage, 0) - 1
  where milestones_done is null
    and status = 'Closed'
    and coalesce(stage, 0) >= 4;

  alter table public.deals
    add constraint deals_milestones_done_shape check (
      milestones_done is null
      or (
        jsonb_typeof(milestones_done) = 'array'
        and jsonb_array_length(milestones_done) = 10
        and not jsonb_path_exists(milestones_done, '$[*] ? (@.type() != "boolean")')
      )
    );
  alter table public.deals add constraint deals_stage_check check (stage >= 0 and stage <= 9);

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
        'name', (array['Opened','EMD Receipt','Buyer Info Received','Schedule Closing','Wire/Cash to Close Awareness','Processing','Buyer Final Doc Review','Closing Date','Funding auth','Disbursed Funds'])[i + 1],
        'state', case
          when coalesce((d.milestones_done ->> i)::boolean, i <= coalesce(d.stage, 0) or d.status = 'Closed') then 'done'
          else 'upcoming' end,
        'date', case
          when i = 0 then d.open_date
          when i = 3 then d.closing_date
          when i = 9 and d.status = 'Closed' then d.closing_date
          else null end
      ) order by i)
      from generate_series(0, 9) as i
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
  if position('p_stage >= 9' in src) > 0 and position('p_stage >= 10' in src) = 0 then
    return;
  end if;
  if position('p_stage >= 10' in src) = 0 then
    raise exception 'drift: private.order_phase is not the MF-123 body';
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
    when p_stage >= 9 then 3
    when p_stage >= 7 then 2
    when p_stage >= 3 then 1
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
  if src_md5 is distinct from '234a299df0e5fc85724eb86b455d2b27' then
    raise exception 'readback: rpc_tc_file_summaries is not the MF-068 body (md5 %)', coalesce(src_md5, 'missing');
  end if;
  select pg_get_constraintdef(oid) into cdef
    from pg_catalog.pg_constraint
    where conname = 'deals_milestones_done_shape' and conrelid = 'public.deals'::regclass;
  if cdef is null or position('jsonb_array_length(milestones_done) = 10' in cdef) = 0 then
    raise exception 'readback: deals_milestones_done_shape is not the length-10 check (%)', coalesce(cdef, 'missing');
  end if;
  select pg_get_constraintdef(oid) into stage_cdef
    from pg_catalog.pg_constraint
    where conname = 'deals_stage_check' and conrelid = 'public.deals'::regclass;
  if stage_cdef is null
     or (position('stage <= 9' in stage_cdef) = 0
         and position('stage between 0 and 9' in lower(stage_cdef)) = 0) then
    raise exception 'readback: deals_stage_check is not 0..9 (%)', coalesce(stage_cdef, 'missing');
  end if;
  select p.prosrc into phase_src
    from pg_proc p
    where p.oid = 'private.order_phase(integer, text)'::regprocedure;
  if position('p_stage >= 9' in coalesce(phase_src, '')) = 0
     or position('p_stage >= 10' in coalesce(phase_src, '')) > 0 then
    raise exception 'readback: private.order_phase is not the pre-MF-123 body';
  end if;
  select count(*) into leftover
    from public.deals
    where milestones_done is not null
      and jsonb_typeof(milestones_done) = 'array'
      and jsonb_array_length(milestones_done) = 11;
  if leftover > 0 then
    raise exception 'readback: % deals still have a length-11 milestones_done set', leftover;
  end if;
end $readback$;

commit;
