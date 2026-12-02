-- MF-095 (Matt Landsberg, Portal Feedback Dec 1 2026, 11:26 AM ET, Gmail 1a2326dd12b46efb;
-- confirmed Dec 1 2026, 3:16 PM ET, Gmail 1a23340d083262bb. Requests row 528):
-- Remove "Proceeds of $5,000.00 or more must be sent by wire transfer." from seller proceeds.
-- That sentence is not CLA's policy for money the seller receives. It is not added to any buyer form.
-- seller_proceeds v4 = v3 without the proceeds_wire_note info field.
-- Method label, acknowledgment text, notes label, options and bank fields stay as they are on v3.
-- Same publish rule as 20261131240000: only untouched to-do copies with no answers move.
-- A copy with saved answers, or one already in progress, keeps its version and its answers.
-- Does not change who can read or write, and adds no functions.
-- Not applied on TEST by this change. Needs a rule 27 review before merge.
-- Rollback: supabase/rollbacks/20261201120000_mf095_seller_wire_note.sql
begin;
set local lock_timeout = '3s';

do $tpl$
declare
  sp_active integer;
  sf jsonb;
begin
  select t.version into sp_active from public.task_templates t where t.code = 'seller_proceeds' and t.active order by t.version desc limit 1;
  if sp_active = 4 then
    null;
  elsif sp_active is distinct from 3 or exists (select 1 from public.task_templates t where t.code = 'seller_proceeds' and t.version = 4) then
    raise exception 'drift: seller_proceeds v3 is not the active version';
  else
    select jsonb_agg(e.elem order by e.ord) into sf
    from public.task_templates t
    cross join lateral jsonb_array_elements(t.fields) with ordinality as e(elem, ord)
    where t.code = 'seller_proceeds' and t.version = 3 and e.elem->>'k' <> 'proceeds_wire_note';

    update public.task_templates set active = false where code = 'seller_proceeds' and active;
    insert into public.task_templates (code, version, title, description, roles, due_days, due_anchor, fields, active, published_at, agent_roles, client_only, lane, audiences)
    select t.code, 4, t.title, t.description, t.roles, t.due_days, t.due_anchor, sf, true, now(), t.agent_roles, t.client_only, t.lane, t.audiences
    from public.task_templates t where t.code = 'seller_proceeds' and t.version = 3;
  end if;

  update public.tasks task
  set template_id = nxt.id, template_version = nxt.version, title = nxt.title, description = nxt.description
  from public.task_templates nxt
  where nxt.active and nxt.code = 'seller_proceeds' and task.template_code = 'seller_proceeds'
    and task.kind = 'form' and task.status = 'todo' and task.saved_at is null
    and coalesce(task.form_data, '{}'::jsonb) = '{}'::jsonb
    and task.template_version < nxt.version;
end
$tpl$;

do $readback$
declare
  sf jsonb;
  v3 jsonb;
  n int;
  n3 int;
begin
  if (select version from public.task_templates where code = 'seller_proceeds' and active order by version desc limit 1) is distinct from 4 then
    raise exception 'readback: seller_proceeds v4 is not active'; end if;
  select fields into sf from public.task_templates where code = 'seller_proceeds' and version = 4;
  select fields into v3 from public.task_templates where code = 'seller_proceeds' and version = 3;
  if exists (select 1 from jsonb_array_elements(sf) x where x->>'k' = 'proceeds_wire_note') then
    raise exception 'readback: the $5,000 wire note is still on seller proceeds'; end if;
  if exists (select 1 from jsonb_array_elements(sf) x where coalesce(x->>'text', '') ilike '%5,000%') then
    raise exception 'readback: a $5,000 sentence is still on the active seller proceeds form'; end if;
  if not exists (select 1 from jsonb_array_elements(v3) x where x->>'k' = 'proceeds_wire_note'
    and x->>'text' = 'Proceeds of $5,000.00 or more must be sent by wire transfer.') then
    raise exception 'readback: seller_proceeds v3 should keep the old wire note'; end if;
  if not exists (select 1 from jsonb_array_elements(sf) x where x->>'k' = 'proceeds_ack' and x->>'req' = 'true') then
    raise exception 'readback: the acknowledgment checkbox is missing'; end if;
  if (select x->>'text' from jsonb_array_elements(sf) x where x->>'k' = 'proceeds_statement')
     is distinct from (select x->>'text' from jsonb_array_elements(v3) x where x->>'k' = 'proceeds_statement') then
    raise exception 'readback: the seller proceeds acknowledgment text changed'; end if;
  if (select x->>'label' from jsonb_array_elements(sf) x where x->>'k' = 'method')
     is distinct from (select x->>'label' from jsonb_array_elements(v3) x where x->>'k' = 'method') then
    raise exception 'readback: the proceeds method label changed'; end if;
  if (sf->-1)->>'k' <> 'notes' then raise exception 'readback: notes is not the last field'; end if;
  if (select x->>'label' from jsonb_array_elements(sf) x where x->>'k' = 'notes')
     is distinct from (select x->>'label' from jsonb_array_elements(v3) x where x->>'k' = 'notes') then
    raise exception 'readback: the notes label changed'; end if;
  if exists (select 1 from jsonb_array_elements(sf) x where x->>'k' in ('bank_address', 'bank_street')) then
    raise exception 'readback: a bank address field was added'; end if;
  select count(*) into n from jsonb_array_elements(sf);
  select count(*) into n3 from jsonb_array_elements(v3);
  if n is distinct from n3 - 1 then raise exception 'readback: v4 should have one fewer field than v3, got % vs %', n, n3; end if;
end
$readback$;

commit;
