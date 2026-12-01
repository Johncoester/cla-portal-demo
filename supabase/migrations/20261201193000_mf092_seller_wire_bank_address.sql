-- MF-092 (Matt Landsberg, Portal Feedback Dec 1 2026, 11:26 AM ET, Gmail 1a2326dd12b46efb,
-- confirmed Dec 1, 3:16 PM ET, Gmail 1a23340d083262bb). Tracker MF-092, Requests row 525.
-- Seller task "How you want your proceeds" only. When Wire transfer is selected, ask
-- "What is the address associated with this bank account?"
-- seller_proceeds v4 = v3 plus that one required text field, after the name on the account.
-- Does not change the $5,000 wire note, the notes label, other tasks, who can see the task,
-- RLS, grants, or functions. The existing form validator already hides a field whose "when"
-- does not match, and already requires a field marked required.
-- Only untouched to-do copies with no answers move. Copies with saved answers keep their version.
-- Needs seller_proceeds v3 active (CONNECT-5). Not applied by this pull request.
-- Rule 27 review before merge: this is a database change.
-- Rollback: supabase/rollbacks/20261201193000_mf092_seller_wire_bank_address.sql
begin;
set local lock_timeout = '3s';

do $tpl$
declare
  sp_active integer;
  sf jsonb;
  bank jsonb := '{"k":"bank_address","label":"What is the address associated with this bank account?","type":"text","req":true,"when":["method","Wire transfer"]}'::jsonb;
begin
  select t.version into sp_active from public.task_templates t where t.code = 'seller_proceeds' and t.active order by t.version desc limit 1;
  if sp_active = 4 then
    null;
  elsif sp_active is distinct from 3 or exists (select 1 from public.task_templates t where t.code = 'seller_proceeds' and t.version = 4) then
    raise exception 'drift: seller_proceeds v3 is not the active version';
  else
    select jsonb_agg(x.elem order by x.sort) into sf
    from (
      select e.elem, e.ord::numeric as sort
      from public.task_templates t
      cross join lateral jsonb_array_elements(t.fields) with ordinality as e(elem, ord)
      where t.code = 'seller_proceeds' and t.version = 3
      union all
      select bank, e.ord::numeric + 0.5
      from public.task_templates t
      cross join lateral jsonb_array_elements(t.fields) with ordinality as e(elem, ord)
      where t.code = 'seller_proceeds' and t.version = 3 and e.elem->>'k' = 'account_name'
    ) x;

    if sf is null or not exists (select 1 from jsonb_array_elements(sf) f where f->>'k' = 'bank_address') then
      raise exception 'drift: could not add the bank address question after the name on the account';
    end if;

    update public.task_templates set active = false where code = 'seller_proceeds' and active;
    insert into public.task_templates (code, version, title, description, roles, due_days, due_anchor, fields, active, published_at, agent_roles, client_only, lane, audiences)
    select t.code, 4, t.title, t.description, t.roles, t.due_days, t.due_anchor, sf, true, now(), t.agent_roles, t.client_only, t.lane, t.audiences
    from public.task_templates t where t.code = 'seller_proceeds' and t.version = 3;
  end if;

  update public.tasks task
  set template_id = nxt.id, template_version = nxt.version, title = nxt.title, description = nxt.description
  from public.task_templates nxt
  where nxt.active and nxt.code = 'seller_proceeds' and task.template_code = nxt.code
    and task.kind = 'form' and task.status = 'todo' and task.saved_at is null
    and coalesce(task.form_data, '{}'::jsonb) = '{}'::jsonb
    and task.template_version < nxt.version;
end
$tpl$;

do $readback$
declare sf jsonb; n3 int; n4 int; wire text; notes text;
begin
  if (select version from public.task_templates where code = 'seller_proceeds' and active order by version desc limit 1) is distinct from 4 then
    raise exception 'readback: seller_proceeds v4 is not active'; end if;
  select fields into sf from public.task_templates where code = 'seller_proceeds' and version = 4;
  if (select x->>'label' from jsonb_array_elements(sf) x where x->>'k' = 'bank_address') is distinct from 'What is the address associated with this bank account?' then
    raise exception 'readback: bank address question'; end if;
  if (select x->>'type' from jsonb_array_elements(sf) x where x->>'k' = 'bank_address') is distinct from 'text' then
    raise exception 'readback: bank address type'; end if;
  if (select x->>'req' from jsonb_array_elements(sf) x where x->>'k' = 'bank_address') is distinct from 'true' then
    raise exception 'readback: bank address must be required'; end if;
  if (select x->'when' from jsonb_array_elements(sf) x where x->>'k' = 'bank_address') is distinct from '["method","Wire transfer"]'::jsonb then
    raise exception 'readback: bank address shows only for Wire transfer'; end if;
  if (
    select (bank.ord - name.ord) from
      (select ord from jsonb_array_elements(sf) with ordinality e(elem, ord) where elem->>'k' = 'account_name') name,
      (select ord from jsonb_array_elements(sf) with ordinality e(elem, ord) where elem->>'k' = 'bank_address') bank
  ) is distinct from 1 then
    raise exception 'readback: bank address must follow the name on the account'; end if;
  select x->>'text' into wire from jsonb_array_elements(sf) x where x->>'k' = 'proceeds_wire_note';
  if wire is distinct from 'Proceeds of $5,000.00 or more must be sent by wire transfer.' then
    raise exception 'readback: the $5,000 wire note changed'; end if;
  select x->>'label' into notes from jsonb_array_elements(sf) x where x->>'k' = 'notes';
  if notes is distinct from 'Anything else we should know?' then
    raise exception 'readback: the notes label changed'; end if;
  select count(*) into n3 from public.task_templates t, jsonb_array_elements(t.fields) where t.code = 'seller_proceeds' and t.version = 3;
  select count(*) into n4 from jsonb_array_elements(sf);
  if n4 is distinct from n3 + 1 then raise exception 'readback: expected one new field, v3 % v4 %', n3, n4; end if;
  if exists (select 1 from public.task_templates t, jsonb_array_elements(t.fields) f where t.code = 'seller_proceeds' and t.version = 3 and f->>'k' = 'bank_address') then
    raise exception 'readback: v3 was rewritten'; end if;
  if exists (select 1 from public.task_templates t where t.code = 'seller_proceeds' and t.version < 4 and t.active) then
    raise exception 'readback: an older proceeds version is still active'; end if;
end
$readback$;

commit;
