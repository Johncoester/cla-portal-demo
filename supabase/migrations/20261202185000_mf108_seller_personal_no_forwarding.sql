-- MF-108 (Matt Landsberg, confirmed Dec 2 2026, 11:20 AM ET, Gmail 1a2378f2929feda0; ticket from Matts Feed Back. Tracker row MF-108).
-- Seller Personal information: remove the "Forwarding address" question. The seller Forwarding address task still collects it.
-- personal_info v11 = the active v10 questions without forwarding_address. The buyer form never had it (MF-074), so nothing changes for buyers.
-- Same publish rule as 20261131080000: only untouched to-do copies with no answers move to v11.
-- A copy with saved answers keeps its version and its answers (nothing is deleted).
-- Does not change who can read or write, and adds no functions. The forwarding_address task template is not touched.
-- Not applied by this pull request. Rollback: supabase/rollbacks/20261202143000_mf108_seller_personal_no_forwarding.sql
begin;
set local lock_timeout = '3s';

do $tpl$
declare pi_active integer; f jsonb;
begin
  select t.version into pi_active from public.task_templates t
    where t.code = 'personal_info' and t.active order by t.version desc limit 1;

  if pi_active = 11 then
    null;   -- already published
  elsif pi_active is distinct from 10 or exists (select 1 from public.task_templates t where t.code = 'personal_info' and t.version = 11) then
    raise exception 'drift: personal_info v10 is not the active version';
  else
    select jsonb_agg(e.elem order by e.ord) into f
    from public.task_templates t
    cross join lateral jsonb_array_elements(t.fields) with ordinality as e(elem, ord)
    where t.code = 'personal_info' and t.version = 10 and e.elem->>'k' <> 'forwarding_address';

    if (select count(*) from jsonb_array_elements(f)) <> 50 then
      raise exception 'drift: personal_info v10 should have 51 questions before this change';
    end if;

    update public.task_templates set active = false where code = 'personal_info' and active;
    insert into public.task_templates (code, version, title, description, roles, due_days, due_anchor, fields, active, published_at, agent_roles, client_only, lane, audiences)
    select t.code, 11, t.title,
      'Buyer and seller personal details. Sellers also answer property and utility questions. Spouse information is a section on this form.',
      t.roles, t.due_days, t.due_anchor, f, true, now(), t.agent_roles, t.client_only, t.lane, t.audiences
    from public.task_templates t where t.code = 'personal_info' and t.version = 10;
  end if;

  update public.tasks task
  set template_id = nxt.id, template_version = nxt.version, title = nxt.title, description = nxt.description
  from public.task_templates nxt
  where nxt.active and nxt.code = 'personal_info' and task.template_code = 'personal_info'
    and task.kind = 'form' and task.status = 'todo' and task.saved_at is null
    and coalesce(task.form_data, '{}'::jsonb) = '{}'::jsonb
    and task.template_version < nxt.version;
end
$tpl$;

do $readback$
declare pf jsonb;
begin
  if (select version from public.task_templates where code = 'personal_info' and active order by version desc limit 1) is distinct from 11 then
    raise exception 'readback: personal_info v11 is not active'; end if;
  select fields into pf from public.task_templates where code = 'personal_info' and version = 11;
  if exists (select 1 from jsonb_array_elements(pf) x where x->>'k' = 'forwarding_address') then
    raise exception 'readback: forwarding_address is still on the form'; end if;
  if (select count(*) from jsonb_array_elements(pf)) <> 50 then raise exception 'readback: expected 50 questions'; end if;
  if not exists (select 1 from jsonb_array_elements(pf) x where x->>'k' = 'entity_tax_id') then raise exception 'readback: EIN missing'; end if;
  if not exists (select 1 from jsonb_array_elements(pf) x where x->>'k' = 'leaving_town') then raise exception 'readback: leaving_town must stay (MF-109 is separate)'; end if;
  if not exists (select 1 from jsonb_array_elements(pf) x where x->>'k' = 'in_state') then raise exception 'readback: in_state (MF-042) must stay'; end if;
  if (select version from public.task_templates where code = 'forwarding_address' and active order by version desc limit 1) is null then
    raise exception 'readback: the Forwarding address task template is missing'; end if;
end
$readback$;

commit;
