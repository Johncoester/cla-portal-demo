-- MF-115 (Matt Landsberg, confirmed Dec 4 2026, 1:58 PM ET, Gmail 1a2426c754e20f51, reply to confirm-back 1a23c7e8b18f43a0; ticket from Matts Feed Back. Tracker row MF-115).
-- Seller Outstanding Mortgage Information only. Builds on MF-106 (v3, the required "Are there any other mortgages or HELOCs on the property?" Yes/No) and replaces its "Yes/No is enough".
-- mortgage_info v4 = the active v3 questions plus, shown only when that answer is Yes:
--   two optional payoff sections (Lender, Current servicer, Loan number, Type each) with a small heading each, and one optional notes box.
-- Every new question is optional (req false). They carry when other_mortgages = Yes, so No and the "No mortgage on this property" tick never ask for them.
-- Same publish rule as MF-106/MF-097/MF-109: only untouched to-do copies with no answers move to v4.
-- A copy with saved answers keeps its version and its answers (nothing is deleted), so nobody who already answered is blocked.
-- Does not change who can read or write, and adds no functions.
-- Apply only after MF-106 (20261202233000_mf106_other_mortgages.sql) is applied: v3 must be the active version.
-- Not applied by this pull request. Rollback: supabase/rollbacks/20261204193000_mf115_additional_payoffs.sql
begin;
set local lock_timeout = '3s';

do $tpl$
declare mi_active integer; f jsonb;
begin
  select t.version into mi_active from public.task_templates t
    where t.code = 'mortgage_info' and t.active order by t.version desc limit 1;

  if mi_active = 4 then
    null;   -- already published
  elsif mi_active is distinct from 3 or exists (select 1 from public.task_templates t where t.code = 'mortgage_info' and t.version = 4) then
    raise exception 'drift: mortgage_info v3 is not the active version';
  else
    select t.fields || $q$[{"k":"addl_1_head","label":"Additional payoff 1","type":"info","req":false,"when":["other_mortgages","Yes"],"text":"Optional. Fill in what you know."},{"k":"addl_1_lender","label":"Additional payoff 1: Lender","type":"text","req":false,"when":["other_mortgages","Yes"]},{"k":"addl_1_servicer","label":"Additional payoff 1: Current servicer","type":"text","req":false,"when":["other_mortgages","Yes"]},{"k":"addl_1_loan_number","label":"Additional payoff 1: Loan number","type":"text","req":false,"when":["other_mortgages","Yes"]},{"k":"addl_1_type","label":"Additional payoff 1: Type","type":"text","req":false,"when":["other_mortgages","Yes"]},{"k":"addl_2_head","label":"Additional payoff 2","type":"info","req":false,"when":["other_mortgages","Yes"],"text":"Optional. Fill in what you know."},{"k":"addl_2_lender","label":"Additional payoff 2: Lender","type":"text","req":false,"when":["other_mortgages","Yes"]},{"k":"addl_2_servicer","label":"Additional payoff 2: Current servicer","type":"text","req":false,"when":["other_mortgages","Yes"]},{"k":"addl_2_loan_number","label":"Additional payoff 2: Loan number","type":"text","req":false,"when":["other_mortgages","Yes"]},{"k":"addl_2_type","label":"Additional payoff 2: Type","type":"text","req":false,"when":["other_mortgages","Yes"]},{"k":"addl_notes","label":"Notes about the additional payoffs","type":"textarea","req":false,"when":["other_mortgages","Yes"]}]$q$::jsonb
      into f
    from public.task_templates t where t.code = 'mortgage_info' and t.version = 3;

    if (select count(*) from jsonb_array_elements(f)) <> 14 then
      raise exception 'drift: mortgage_info v3 should have 3 questions, so v3 plus the 11 new ones should total 14';
    end if;

    update public.task_templates set active = false where code = 'mortgage_info' and active;
    insert into public.task_templates (code, version, title, description, roles, due_days, due_anchor, fields, active, published_at, agent_roles, client_only, lane, audiences)
    select t.code, 4, t.title, 'Each mortgage to be paid off at closing. Add another mortgage if there is more than one. If there are other mortgages or HELOCs, add up to two more payoffs.',
      t.roles, t.due_days, t.due_anchor, f, true, now(), t.agent_roles, t.client_only, t.lane, t.audiences
    from public.task_templates t where t.code = 'mortgage_info' and t.version = 3;
  end if;

  update public.tasks task
  set template_id = nxt.id, template_version = nxt.version, title = nxt.title, description = nxt.description
  from public.task_templates nxt
  where nxt.active and nxt.code = 'mortgage_info' and task.template_code = 'mortgage_info'
    and task.kind = 'form' and task.status = 'todo' and task.saved_at is null
    and coalesce(task.form_data, '{}'::jsonb) = '{}'::jsonb
    and task.template_version < nxt.version;
end
$tpl$;

do $readback$
declare mf jsonb; x jsonb; k text; n integer;
begin
  if (select version from public.task_templates where code = 'mortgage_info' and active order by version desc limit 1) is distinct from 4 then
    raise exception 'readback: mortgage_info v4 is not active'; end if;
  select fields into mf from public.task_templates where code = 'mortgage_info' and version = 4;
  if (select count(*) from jsonb_array_elements(mf)) <> 14 then raise exception 'readback: expected 14 questions'; end if;
  -- the v3 questions are unchanged: the tick, the list, and the required Yes/No
  if not exists (select 1 from jsonb_array_elements(mf) e where e->>'k' = 'none') or not exists (select 1 from jsonb_array_elements(mf) e where e->>'k' = 'mortgages' and e->>'type' = 'mortgages') then
    raise exception 'readback: the mortgage list or the no-mortgage tick is missing'; end if;
  if not exists (select 1 from jsonb_array_elements(mf) e where e->>'k' = 'other_mortgages' and e->>'type' = 'select' and e->>'req' = 'true' and e->'opts' = '["Yes","No"]'::jsonb and not (e ? 'when')) then
    raise exception 'readback: the required Yes/No changed'; end if;
  -- every new question exists, is optional, and only shows on Yes
  n := 0;
  foreach k in array array['addl_1_head','addl_1_lender','addl_1_servicer','addl_1_loan_number','addl_1_type','addl_2_head','addl_2_lender','addl_2_servicer','addl_2_loan_number','addl_2_type','addl_notes'] loop
    select e into x from jsonb_array_elements(mf) e where e->>'k' = k;
    if x is null then raise exception 'readback: % is missing', k; end if;
    if coalesce(x->>'req', 'false') <> 'false' then raise exception 'readback: % must be optional', k; end if;
    if x->'when' is distinct from '["other_mortgages","Yes"]'::jsonb then raise exception 'readback: % must show only when other_mortgages is Yes', k; end if;
    n := n + 1;
  end loop;
  if n <> 11 then raise exception 'readback: expected 11 new questions'; end if;
  if (select count(*) from jsonb_array_elements(mf) e where e->>'req' = 'true') <> 1 then
    raise exception 'readback: only the Yes/No may be required'; end if;
  if exists (select 1 from public.task_templates t where t.code = 'mortgage_info' and t.version = 3 and t.active) then
    raise exception 'readback: mortgage_info v3 is still active'; end if;
  if exists (select 1 from public.task_templates t, jsonb_array_elements(t.fields) e where t.code <> 'mortgage_info' and e->>'k' ~ '^addl_(1|2)_|^addl_notes$') then
    raise exception 'readback: the additional payoff questions were added to another task'; end if;
end
$readback$;

commit;
