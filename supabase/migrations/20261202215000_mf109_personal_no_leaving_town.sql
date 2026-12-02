-- MF-109 (Matt Landsberg, confirmed Dec 2 2026, 11:20 AM ET, Gmail 1a2378f2929feda0; ticket from Matts Feed Back. Tracker row MF-109).
-- Seller AND buyer Personal information: remove the "Leaving town before closing?" question, and its "Travel dates" follow-up.
-- Travel dates is shown only when Leaving town is Yes (seller form), so it goes with it. No other question is removed.
-- The seller intake "In-state resident?" Yes/No (MF-042, key in_state) stays.
-- personal_info v12 = the active v11 questions without leaving_town and travel_dates (50 -> 48).
-- Same publish rule as MF-108: only untouched to-do copies with no answers move to v12.
-- A copy with saved answers keeps its version and its answers (nothing is deleted).
-- Does not change who can read or write, and adds no functions.
-- Not applied by this pull request. Rollback: supabase/rollbacks/20261202215000_mf109_personal_no_leaving_town.sql
begin;
set local lock_timeout = '3s';

do $tpl$
declare pi_active integer; f jsonb;
begin
  select t.version into pi_active from public.task_templates t
    where t.code = 'personal_info' and t.active order by t.version desc limit 1;

  if pi_active = 12 then
    null;   -- already published
  elsif pi_active is distinct from 11 or exists (select 1 from public.task_templates t where t.code = 'personal_info' and t.version = 12) then
    raise exception 'drift: personal_info v11 is not the active version';
  else
    select jsonb_agg(e.elem order by e.ord) into f
    from public.task_templates t
    cross join lateral jsonb_array_elements(t.fields) with ordinality as e(elem, ord)
    where t.code = 'personal_info' and t.version = 11 and e.elem->>'k' not in ('leaving_town', 'travel_dates');

    if (select count(*) from jsonb_array_elements(f)) <> 48 then
      raise exception 'drift: personal_info v11 should have 50 questions before this change';
    end if;

    update public.task_templates set active = false where code = 'personal_info' and active;
    insert into public.task_templates (code, version, title, description, roles, due_days, due_anchor, fields, active, published_at, agent_roles, client_only, lane, audiences)
    select t.code, 12, t.title,
      'Buyer and seller personal details. Sellers also answer property and utility questions. Spouse information is a section on this form.',
      t.roles, t.due_days, t.due_anchor, f, true, now(), t.agent_roles, t.client_only, t.lane, t.audiences
    from public.task_templates t where t.code = 'personal_info' and t.version = 11;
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
  if (select version from public.task_templates where code = 'personal_info' and active order by version desc limit 1) is distinct from 12 then
    raise exception 'readback: personal_info v12 is not active'; end if;
  select fields into pf from public.task_templates where code = 'personal_info' and version = 12;
  if exists (select 1 from jsonb_array_elements(pf) x where x->>'k' in ('leaving_town', 'travel_dates')) then
    raise exception 'readback: leaving_town or travel_dates is still on the form'; end if;
  if (select count(*) from jsonb_array_elements(pf)) <> 48 then raise exception 'readback: expected 48 questions'; end if;
  if not exists (select 1 from jsonb_array_elements(pf) x where x->>'k' = 'entity_tax_id') then raise exception 'readback: EIN missing'; end if;
  if not exists (select 1 from jsonb_array_elements(pf) x where x->>'k' = 'in_state') then raise exception 'readback: in_state (MF-042) must stay'; end if;
  if exists (select 1 from jsonb_array_elements(pf) x where x->>'k' = 'forwarding_address') then raise exception 'readback: forwarding_address must stay off (MF-108)'; end if;
  if not exists (select 1 from jsonb_array_elements(pf) x where x->>'k' = 'divorce') then raise exception 'readback: divorce question missing'; end if;
end
$readback$;

commit;
