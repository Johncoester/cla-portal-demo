-- MF-096 (Matt Landsberg, Portal Feedback Dec 1 2026, 11:26 AM ET, Gmail 1a2326dd12b46efb.
-- Confirmed Dec 1, 3:16 PM ET, Gmail 1a23340d083262bb. Tracker row MF-096, Requests row 529).
-- Seller Forwarding address task only: add an optional "Additional instructions or notes" box.
-- forwarding_address v2 = the active v1 questions, unchanged, plus that notes question at the end.
-- Same publish rule as 20261131080000: only untouched to-do copies with no answers move to v2.
-- A copy with saved answers keeps its version and its answers. Confirm HOA (MF-097) is not changed.
-- Existing question labels are not changed (MF-094). Does not change who can read or write, and adds no functions.
-- Not applied by this pull request. Rollback: supabase/rollbacks/20261201130000_mf096_forwarding_notes.sql
begin;
set local lock_timeout = '3s';

do $tpl$
declare fa_active integer; f jsonb; notes jsonb;
begin
  select t.version into fa_active from public.task_templates t
    where t.code = 'forwarding_address' and t.active order by t.version desc limit 1;

  if fa_active = 2 then
    select t.fields into f from public.task_templates t
      where t.code = 'forwarding_address' and t.version = 2;
    if not exists (
      select 1 from jsonb_array_elements(f) x
      where x->>'k' = 'notes' and x->>'label' = 'Additional instructions or notes'
        and x->>'type' = 'textarea' and x->>'req' = 'false'
    ) then
      raise exception 'drift: forwarding_address v2 is not the notes version';
    end if;
  elsif fa_active is distinct from 1
     or exists (select 1 from public.task_templates t where t.code = 'forwarding_address' and t.version = 2) then
    raise exception 'drift: forwarding_address v1 is not the active version';
  else
    select t.fields into f from public.task_templates t
      where t.code = 'forwarding_address' and t.version = 1;
    if exists (select 1 from jsonb_array_elements(f) x where x->>'k' = 'notes') then
      raise exception 'drift: forwarding_address v1 already has a notes question';
    end if;
    if (select count(*) from jsonb_array_elements(f) x where x->>'k' in ('street', 'city', 'state', 'zip')) <> 4 then
      raise exception 'drift: forwarding_address v1 is missing the address questions';
    end if;

    notes := jsonb_build_array(jsonb_build_object(
      'k', 'notes',
      'label', 'Additional instructions or notes',
      'type', 'textarea',
      'req', false
    ));
    f := f || notes;

    update public.task_templates set active = false where code = 'forwarding_address' and active;
    insert into public.task_templates (code, version, title, description, roles, due_days, due_anchor, fields, active, published_at, agent_roles, client_only, lane, audiences)
    select t.code, 2, t.title, t.description, t.roles, t.due_days, t.due_anchor, f, true, now(), t.agent_roles, t.client_only, t.lane, t.audiences
    from public.task_templates t where t.code = 'forwarding_address' and t.version = 1;
  end if;

  update public.tasks task
  set template_id = nxt.id, template_version = nxt.version, title = nxt.title, description = nxt.description
  from public.task_templates nxt
  where nxt.active and nxt.code = 'forwarding_address' and task.template_code = 'forwarding_address'
    and task.kind = 'form' and task.status = 'todo' and task.saved_at is null
    and coalesce(task.form_data, '{}'::jsonb) = '{}'::jsonb
    and task.template_version < nxt.version;
end
$tpl$;

do $readback$
declare f jsonb; notes jsonb; hoa int;
begin
  if (select version from public.task_templates where code = 'forwarding_address' and active order by version desc limit 1) is distinct from 2 then
    raise exception 'readback: forwarding_address v2 is not active';
  end if;
  select fields into f from public.task_templates where code = 'forwarding_address' and version = 2;
  select x into notes from jsonb_array_elements(f) x where x->>'k' = 'notes';
  if notes is null then raise exception 'readback: notes question missing'; end if;
  if notes->>'label' is distinct from 'Additional instructions or notes' then raise exception 'readback: notes label'; end if;
  if notes->>'type' is distinct from 'textarea' or notes->>'req' is distinct from 'false' then raise exception 'readback: notes must be an optional text box'; end if;
  if (f->-1)->>'k' is distinct from 'notes' then raise exception 'readback: notes should be the last question'; end if;
  if (select count(*) from jsonb_array_elements(f) x where x->>'k' = 'notes') <> 1 then raise exception 'readback: expected one notes question'; end if;
  if exists (
    select 1 from public.task_templates t
    cross join lateral jsonb_array_elements(t.fields) x
    where t.code = 'hoa_info' and t.active and x->>'label' = 'Additional instructions or notes'
  ) then
    raise exception 'readback: notes landed on the live Confirm HOA form';
  end if;
  select count(*) into hoa from public.task_templates where code = 'hoa_info';
  if hoa is null then raise exception 'readback: hoa count'; end if;
end
$readback$;

commit;
