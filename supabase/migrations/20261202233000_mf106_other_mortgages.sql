-- MF-106 (Matt Landsberg, confirmed Dec 2 2026, 11:20 AM ET, Gmail 1a2378f2929feda0; ticket from Matts Feed Back. Tracker row MF-106).
-- Seller Outstanding Mortgage Information only: add a REQUIRED Yes/No question, "Are there any other mortgages or HELOCs on the property?".
-- No follow-up questions when the answer is Yes (Matt: "that is enough").
-- mortgage_info v3 = the active v2 questions plus that one select. The "No mortgage on this property" tick hides it with the other questions
-- (the existing none rule), so a seller with no mortgage is not asked it.
-- Same publish rule as MF-097/MF-109: only untouched to-do copies with no answers move to v3.
-- A copy with saved answers keeps its version and its answers (nothing is deleted), so nobody who already answered is blocked by the new question.
-- Does not change who can read or write, and adds no functions.
-- Not applied by this pull request. Rollback: supabase/rollbacks/20261202233000_mf106_other_mortgages.sql
begin;
set local lock_timeout = '3s';

do $tpl$
declare mi_active integer; f jsonb;
begin
  select t.version into mi_active from public.task_templates t
    where t.code = 'mortgage_info' and t.active order by t.version desc limit 1;

  if mi_active = 3 then
    null;   -- already published
  elsif mi_active is distinct from 2 or exists (select 1 from public.task_templates t where t.code = 'mortgage_info' and t.version = 3) then
    raise exception 'drift: mortgage_info v2 is not the active version';
  else
    select t.fields || $q$[{"k":"other_mortgages","label":"Are there any other mortgages or HELOCs on the property?","type":"select","req":true,"opts":["Yes","No"]}]$q$::jsonb
      into f
    from public.task_templates t where t.code = 'mortgage_info' and t.version = 2;

    if (select count(*) from jsonb_array_elements(f)) <> 3 then
      raise exception 'drift: mortgage_info v2 should have 2 questions before this change';
    end if;

    update public.task_templates set active = false where code = 'mortgage_info' and active;
    insert into public.task_templates (code, version, title, description, roles, due_days, due_anchor, fields, active, published_at, agent_roles, client_only, lane, audiences)
    select t.code, 3, t.title, t.description,
      t.roles, t.due_days, t.due_anchor, f, true, now(), t.agent_roles, t.client_only, t.lane, t.audiences
    from public.task_templates t where t.code = 'mortgage_info' and t.version = 2;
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
declare mf jsonb; typ text; req text; label text; opts jsonb;
begin
  if (select version from public.task_templates where code = 'mortgage_info' and active order by version desc limit 1) is distinct from 3 then
    raise exception 'readback: mortgage_info v3 is not active'; end if;
  select fields into mf from public.task_templates where code = 'mortgage_info' and version = 3;
  select x->>'type', x->>'req', x->>'label', x->'opts' into typ, req, label, opts from jsonb_array_elements(mf) x where x->>'k' = 'other_mortgages';
  if typ is distinct from 'select' or req is distinct from 'true'
     or label is distinct from 'Are there any other mortgages or HELOCs on the property?' or opts is distinct from '["Yes","No"]'::jsonb then
    raise exception 'readback: other_mortgages is not the required Yes/No, got type % req % label % opts %', typ, req, label, opts; end if;
  if (select count(*) from jsonb_array_elements(mf)) <> 3 then raise exception 'readback: expected 3 questions'; end if;
  if not exists (select 1 from jsonb_array_elements(mf) x where x->>'k' = 'mortgages') or not exists (select 1 from jsonb_array_elements(mf) x where x->>'k' = 'none') then
    raise exception 'readback: the mortgage list or the no-mortgage tick is missing'; end if;
  if exists (select 1 from jsonb_array_elements(mf) x where x->>'k' = 'other_mortgages' and x ? 'when') then
    raise exception 'readback: the Yes/No must have no follow-up condition'; end if;
  if exists (select 1 from public.task_templates t where t.code = 'mortgage_info' and t.version = 2 and t.active) then
    raise exception 'readback: mortgage_info v2 is still active'; end if;
  if exists (select 1 from public.task_templates t, jsonb_array_elements(t.fields) x where t.code <> 'mortgage_info' and x->>'k' = 'other_mortgages') then
    raise exception 'readback: the Yes/No was added to another task'; end if;
end
$readback$;

commit;
