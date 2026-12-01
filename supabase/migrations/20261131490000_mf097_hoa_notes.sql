-- MF-097 (Matt Landsberg, Portal Feedback Dec 1 2026, 11:26 AM ET, Gmail 1a2326dd12b46efb.
-- Confirmed Dec 1 2026, 3:16 PM ET, Gmail 1a23340d083262bb. Tracker row MF-097, Requests row 530).
-- Seller Confirm HOA Information only: add an optional "Additional instructions or notes" box.
-- hoa_info v3 = v2 plus that one textarea. Forwarding address (MF-096) is not changed.
-- Same publish rule as 20261131080000: only untouched to-do copies with no answers move to v3.
-- Copies with saved answers keep their version and answers. Does not change who can read or write, and adds no functions.
-- Rollback: supabase/rollbacks/20261131490000_mf097_hoa_notes.sql
begin;
set local lock_timeout = '3s';

do $tpl$
declare hoa_active integer; f jsonb;
begin
  select t.version into hoa_active from public.task_templates t where t.code = 'hoa_info' and t.active order by t.version desc limit 1;
  if hoa_active = 3 then
    null;   -- already published
  elsif hoa_active is distinct from 2 or exists (select 1 from public.task_templates t where t.code = 'hoa_info' and t.version = 3) then
    raise exception 'drift: hoa_info v2 is not the active version';
  else
    select t.fields || $notes$[{"k":"hoa_notes","label":"Additional instructions or notes","type":"textarea","req":false}]$notes$::jsonb
      into f
    from public.task_templates t where t.code = 'hoa_info' and t.version = 2;

    update public.task_templates set active = false where code = 'hoa_info' and active;
    insert into public.task_templates (code, version, title, description, roles, due_days, due_anchor, fields, active, published_at, agent_roles, client_only, lane, audiences)
    select t.code, 3, t.title,
      'Review the HOA or condo details and confirm they are right. Add any extra instructions if you have them.',
      t.roles, t.due_days, t.due_anchor, f, true, now(), t.agent_roles, t.client_only, t.lane, t.audiences
    from public.task_templates t where t.code = 'hoa_info' and t.version = 2;
  end if;

  update public.tasks task
  set template_id = nxt.id, template_version = nxt.version, title = nxt.title, description = nxt.description
  from public.task_templates nxt
  where nxt.active and nxt.code = 'hoa_info' and task.template_code = 'hoa_info'
    and task.kind = 'form' and task.status = 'todo' and task.saved_at is null
    and coalesce(task.form_data, '{}'::jsonb) = '{}'::jsonb
    and task.template_version < nxt.version;
end
$tpl$;

do $readback$
declare hf jsonb; n int; v2n int; req text; typ text; label text;
begin
  if (select version from public.task_templates where code = 'hoa_info' and active order by version desc limit 1) is distinct from 3 then
    raise exception 'readback: hoa_info v3 is not active'; end if;
  select fields into hf from public.task_templates where code = 'hoa_info' and active;
  select x->>'type', x->>'req', x->>'label' into typ, req, label from jsonb_array_elements(hf) x where x->>'k' = 'hoa_notes';
  if typ is distinct from 'textarea' or req is distinct from 'false' or label is distinct from 'Additional instructions or notes' then
    raise exception 'readback: hoa notes field is not the optional textarea, got type % req % label %', typ, req, label; end if;
  if not exists (select 1 from jsonb_array_elements(hf) x where x->>'k' = 'confirm_hoa' and x->>'req' = 'true') then
    raise exception 'readback: HOA confirmation is no longer required'; end if;
  select count(*) into n from jsonb_array_elements(hf);
  select count(*) into v2n from public.task_templates t, jsonb_array_elements(t.fields) where t.code = 'hoa_info' and t.version = 2;
  if n is distinct from v2n + 1 then raise exception 'readback: expected one new HOA question, got % vs v2 %', n, v2n; end if;
  if exists (
    select 1 from public.task_templates t, jsonb_array_elements(t.fields) x
    where t.code = 'forwarding_address' and x->>'k' = 'hoa_notes'
  ) then raise exception 'readback: notes were added to Forwarding address'; end if;
  if exists (select 1 from public.task_templates t where t.code = 'hoa_info' and t.version = 2 and t.active) then
    raise exception 'readback: hoa_info v2 is still active'; end if;
end
$readback$;

commit;
