-- Before-body of public.rpc_tc_file_summaries(uuid[]), as last defined in
-- supabase/migrations/20261131210000_independent_milestones.sql.
-- md5(prosrc) expected by 20261208033000_mf123_seller_info_milestone.sql: 234a299df0e5fc85724eb86b455d2b27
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
