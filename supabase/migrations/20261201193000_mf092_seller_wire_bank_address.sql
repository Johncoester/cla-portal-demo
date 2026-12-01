-- MF-092 (Matt Landsberg, Portal Feedback Dec 1 2026, 11:26 AM ET, Gmail 1a2326dd12b46efb,
-- confirmed Dec 1, 3:16 PM ET, Gmail 1a23340d083262bb). Tracker MF-092, Requests row 525.
-- Seller task "How you want your proceeds" only. When Wire transfer is selected, ask
-- "What is the address associated with this bank account?"
-- Rule 27 restack: MF-095 (PR 490) already publishes seller_proceeds v4, which is v3
-- without the $5,000 wire note. This file publishes v5 by copying that v4 and adding
-- the bank-address question after the name on the account. It does not treat some other
-- v4 as already done. Apply MF-094 (notes label) and MF-095 first. The notes label is
-- copied from v4, not rewritten here.
-- Does not change who can see the task, RLS, grants, or functions. The existing form
-- validator already hides a field whose "when" does not match, and already requires a
-- field marked required. Only untouched to-do copies with no answers move.
-- Not applied by this pull request.
-- Rollback: supabase/rollbacks/20261201193000_mf092_seller_wire_bank_address.sql
begin;
set local lock_timeout = '3s';

do $tpl$
declare
  sp_active integer;
  sf jsonb;
  bank jsonb := '{"k":"bank_address","label":"What is the address associated with this bank account?","type":"text","req":true,"when":["method","Wire transfer"]}'::jsonb;
  v4_ok boolean;
begin
  select t.version into sp_active from public.task_templates t where t.code = 'seller_proceeds' and t.active order by t.version desc limit 1;

  if sp_active = 5
     and exists (
       select 1 from public.task_templates t, jsonb_array_elements(t.fields) f
       where t.code = 'seller_proceeds' and t.version = 5 and f->>'k' = 'bank_address'
         and f->>'label' = 'What is the address associated with this bank account?'
         and f->>'type' = 'text' and f->>'req' = 'true'
         and f->'when' = '["method","Wire transfer"]'::jsonb)
     and not exists (
       select 1 from public.task_templates t, jsonb_array_elements(t.fields) f
       where t.code = 'seller_proceeds' and t.version = 5
         and (f->>'k' = 'proceeds_wire_note' or coalesce(f->>'text', '') ilike '%5,000%'))
  then
    null;
  else
    select
      sp_active = 4
      and not exists (select 1 from public.task_templates t where t.code = 'seller_proceeds' and t.version = 5)
      and exists (
        select 1 from public.task_templates t, jsonb_array_elements(t.fields) f
        where t.code = 'seller_proceeds' and t.version = 4 and t.active and f->>'k' = 'account_name')
      and exists (
        select 1 from public.task_templates t, jsonb_array_elements(t.fields) f
        where t.code = 'seller_proceeds' and t.version = 4 and t.active and f->>'k' = 'notes')
      and not exists (
        select 1 from public.task_templates t, jsonb_array_elements(t.fields) f
        where t.code = 'seller_proceeds' and t.version = 4 and t.active
          and (f->>'k' in ('proceeds_wire_note', 'bank_address') or coalesce(f->>'text', '') ilike '%5,000%'))
    into v4_ok;

    if not coalesce(v4_ok, false) then
      raise exception 'drift: seller_proceeds v4 without the $5,000 wire note is not the active version';
    end if;

    select jsonb_agg(x.elem order by x.sort) into sf
    from (
      select e.elem, e.ord::numeric as sort
      from public.task_templates t
      cross join lateral jsonb_array_elements(t.fields) with ordinality as e(elem, ord)
      where t.code = 'seller_proceeds' and t.version = 4 and t.active
      union all
      select bank, e.ord::numeric + 0.5
      from public.task_templates t
      cross join lateral jsonb_array_elements(t.fields) with ordinality as e(elem, ord)
      where t.code = 'seller_proceeds' and t.version = 4 and t.active and e.elem->>'k' = 'account_name'
    ) x;

    if sf is null or not exists (select 1 from jsonb_array_elements(sf) f where f->>'k' = 'bank_address') then
      raise exception 'drift: could not add the bank address question after the name on the account';
    end if;

    update public.task_templates set active = false where code = 'seller_proceeds' and active;
    insert into public.task_templates (code, version, title, description, roles, due_days, due_anchor, fields, active, published_at, agent_roles, client_only, lane, audiences)
    select t.code, 5, t.title, t.description, t.roles, t.due_days, t.due_anchor, sf, true, now(), t.agent_roles, t.client_only, t.lane, t.audiences
    from public.task_templates t where t.code = 'seller_proceeds' and t.version = 4;
  end if;

  update public.tasks task
  set template_id = nxt.id, template_version = nxt.version, title = nxt.title, description = nxt.description
  from public.task_templates nxt
  where nxt.active and nxt.code = 'seller_proceeds' and nxt.version = 5 and task.template_code = nxt.code
    and task.kind = 'form' and task.status = 'todo' and task.saved_at is null
    and coalesce(task.form_data, '{}'::jsonb) = '{}'::jsonb
    and task.template_version < nxt.version;
end
$tpl$;

do $readback$
declare sf jsonb; prev jsonb; n4 int; n5 int; notes4 text; notes5 text;
begin
  if (select version from public.task_templates where code = 'seller_proceeds' and active order by version desc limit 1) is distinct from 5 then
    raise exception 'readback: seller_proceeds v5 is not active'; end if;
  select fields into sf from public.task_templates where code = 'seller_proceeds' and version = 5;
  select fields into prev from public.task_templates where code = 'seller_proceeds' and version = 4;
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
  if exists (select 1 from jsonb_array_elements(sf) x where x->>'k' = 'proceeds_wire_note' or coalesce(x->>'text', '') ilike '%5,000%') then
    raise exception 'readback: the $5,000 wire note is on v5'; end if;
  select x->>'label' into notes4 from jsonb_array_elements(prev) x where x->>'k' = 'notes';
  select x->>'label' into notes5 from jsonb_array_elements(sf) x where x->>'k' = 'notes';
  if notes5 is distinct from notes4 then
    raise exception 'readback: the notes label changed from v4'; end if;
  select count(*) into n4 from jsonb_array_elements(prev);
  select count(*) into n5 from jsonb_array_elements(sf);
  if n5 is distinct from n4 + 1 then raise exception 'readback: expected one new field, v4 % v5 %', n4, n5; end if;
  if exists (select 1 from jsonb_array_elements(prev) f where f->>'k' = 'bank_address') then
    raise exception 'readback: v4 was rewritten'; end if;
  if exists (select 1 from public.task_templates t where t.code = 'seller_proceeds' and t.version < 5 and t.active) then
    raise exception 'readback: an older proceeds version is still active'; end if;
end
$readback$;

commit;
