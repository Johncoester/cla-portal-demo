-- Objects the deal-page migration expects, on top of the shortcuts harness
-- after 20261203013000 has been applied. Scratch only.
alter table public.crm_activities add column if not exists occurred_on date;
alter table public.crm_activities add column if not exists modified_by uuid;
alter table public.crm_activities add column if not exists modified_at timestamptz;
alter table public.crm_activities add column if not exists closed_at timestamptz;
alter table public.crm_activities add column if not exists done_at timestamptz;
alter table public.crm_activities add column if not exists repeat_every text not null default '';
alter table public.crm_activities add column if not exists repeat_until date;
alter table public.crm_activities add column if not exists repeat_anchor_day int;
alter table public.crm_activities add column if not exists repeat_of uuid;
alter table public.crm_activities add column if not exists priority text;
alter table public.crm_activities add column if not exists host_id uuid;
alter table public.crm_activities add column if not exists participants text[] not null default '{}';
alter table public.crm_activities add column if not exists all_day boolean not null default false;
alter table public.crm_activities add column if not exists starts_at timestamptz;
alter table public.crm_activities add column if not exists ends_at timestamptz;
alter table public.crm_activities add column if not exists meeting_type text not null default '';

alter table public.contacts add column if not exists company text not null default '';
alter table public.contacts add column if not exists lender_role text not null default '';
alter table public.contacts add column if not exists is_demo boolean not null default false;
alter table public.deal_participants add column if not exists id uuid default gen_random_uuid();
alter table public.deal_participants add column if not exists created_at timestamptz not null default now();
alter table public.deals add column if not exists state text not null default '';
alter table public.deals add column if not exists lender_name text not null default '';
alter table public.deals add column if not exists lender_contact text not null default '';
alter table public.deals add column if not exists processor_id uuid;

create or replace function private.role_can(p_module text) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select private.is_admin() or coalesce((select r.allowed from public.role_module_access r
    where r.role = private.me_role() and r.module = p_module), false)
$fn$;

create or replace function private.crm_deal_row(g public.deals) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, extensions as $fn$
  select jsonb_build_object('id', g.id, 'fileNumber', g.file_number, 'clientName', '', 'contactName', '', 'name', g.file_number)
$fn$;

create or replace function private.office_today() returns date
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select current_date
$fn$;

create or replace function private.crm_assignee_check(p_new uuid, p_old uuid, p_insert boolean, p_kind text default 'owner') returns uuid
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select coalesce(p_new, private.effective_uid())
$fn$;

create or replace function private.crm_owner_check(p_new uuid, p_old uuid, p_insert boolean) returns uuid
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select coalesce(p_new, private.effective_uid())
$fn$;

create or replace function private.crm_required(p_key text) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select false
$fn$;

create or replace function private.crm_next_due(p_due date, p_every text, p_anchor int) returns date
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select p_due + 7
$fn$;

-- TEST body of private.rpc_crm_invited_meetings, read Dec 3 2026.
-- A deal id is not a lead, client, company, or opportunity, so it raises P0002.
create or replace function private.rpc_crm_invited_meetings(p_entity text, p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, extensions
as $rpc_crm_invited_meetings$
begin perform private.crm_need();
  if not exists (select 1 from public.crm_leads where p_entity = 'lead' and id = p_id union all select 1 from public.contacts where p_entity = 'contact' and id = p_id union all select 1 from public.crm_accounts where p_entity = 'account' and id = p_id union all select 1 from public.crm_opportunities where p_entity = 'opportunity' and id = p_id) then raise exception 'Record not found.' using errcode = 'P0002'; end if;
  return coalesce((select jsonb_agg(to_jsonb(a) || jsonb_build_object('hostName', coalesce(private.crm_name(a.host_id), '')) order by a.starts_at)
    from public.crm_activities a where a.kind = 'meeting' and (p_entity || ':' || p_id::text) = any (a.participants) and private.crm_entity_visible(a.entity, a.entity_id)), '[]'::jsonb); end $rpc_crm_invited_meetings$;

create or replace function public.crm_invited_meetings(p_entity text, p_id uuid)
returns jsonb
language plpgsql
stable
set search_path = pg_catalog, public, extensions
as $fn$
begin
  return private.rpc_crm_invited_meetings(p_entity, p_id);
end
$fn$;
grant usage on schema private to authenticated;
revoke all on function private.rpc_crm_invited_meetings(text, uuid) from public, anon;
revoke all on function public.crm_invited_meetings(text, uuid) from public, anon;
grant execute on function private.rpc_crm_invited_meetings(text, uuid) to authenticated;
grant execute on function public.crm_invited_meetings(text, uuid) to authenticated;

insert into public.crm_activities (id, entity, entity_id, kind, subject, participants, host_id, starts_at, created_by)
values ('d6666666-6666-4666-8666-666666666666', 'deal', 'b1111111-1111-4111-8111-111111111111', 'meeting', 'Lender call',
  array['deal:b1111111-1111-4111-8111-111111111111'], 'a3333333-3333-4333-8333-333333333333', now(), 'a3333333-3333-4333-8333-333333333333');

-- The live activity guard, so an insert pays the same trigger work TEST does.
create or replace function private.crm_row_guard()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $crm_row_guard$
declare p text; v_type text; v_id uuid;
begin
  if tg_op = 'DELETE' then raise exception 'CRM records are never deleted; archive them instead.' using errcode = 'P0001'; end if;
  if private.effective_uid() is not null then if tg_table_name in ('crm_leads', 'crm_accounts', 'crm_opportunities', 'crm_activities') then if tg_op = 'UPDATE' and coalesce(private.is_admin(), false) is not true and old.owner_id is distinct from auth.uid() then raise exception 'Only the owner or an admin can change this record.' using errcode = '42501'; end if; if tg_op = 'INSERT' and tg_table_name = 'crm_activities' and coalesce(new.system, false) is not true and coalesce(private.is_admin(), false) is not true and not private.crm_editor() and new.owner_id is not null and new.owner_id is distinct from auth.uid() then raise exception 'Only the owner or an admin can change this record.' using errcode = '42501'; end if; if tg_op = 'INSERT' and tg_table_name <> 'crm_activities' and coalesce(private.is_admin(), false) is not true and not private.crm_editor() and new.owner_id is not null and new.owner_id is distinct from auth.uid() then raise exception 'Only the owner or an admin can change this record.' using errcode = '42501'; end if; elsif not private.crm_editor() then raise exception 'You cannot change CRM records.' using errcode = '42501'; end if; end if;
  if tg_table_name = 'crm_attachments' then
    if tg_op = 'UPDATE' then raise exception 'Attachments are kept as uploaded; they cannot be changed or deleted.' using errcode = 'P0001'; end if;
    new.uploaded_by := coalesce(private.effective_uid(), new.uploaded_by); new.created_at := now(); return new; end if;
  if tg_table_name = 'crm_activities' then
    if tg_op = 'UPDATE' then
      if old.system then raise exception 'This entry was written by the CRM and cannot be changed.' using errcode = 'P0001'; end if;
      if (new.entity, new.entity_id, new.kind) is distinct from (old.entity, old.entity_id, old.kind) then raise exception 'An activity cannot move to another record.' using errcode = 'P0001'; end if;
      new.modified_by := coalesce(private.effective_uid(), new.modified_by); new.modified_at := now(); end if;
    if tg_op = 'INSERT' then new.modified_by := coalesce(private.effective_uid(), new.created_by); new.modified_at := now(); end if;
    if new.kind = 'task' then
      if new.status = 'open' or (tg_op = 'INSERT' and new.status = 'done') then new.status := 'Not Started';
      elsif new.status = 'done' then new.status := 'Completed'; new.cancelled := false;
      elsif new.status = 'cancelled' then new.status := 'Completed'; new.cancelled := true; end if;
      if new.status <> 'Completed' then new.cancelled := false; end if;
      new.owner_id := private.crm_assignee_check(new.owner_id, case when tg_op = 'UPDATE' then old.owner_id end, tg_op = 'INSERT');
      new.closed_at := case when new.status = 'Completed' then coalesce(case when tg_op = 'UPDATE' and old.status = 'Completed' then old.closed_at end, now()) end;
      new.done_at := new.closed_at;
      if not new.reminder then new.reminder_at := null; end if;
      if new.repeat_every = '' then new.repeat_until := null; end if;
    elsif new.kind = 'meeting' and (tg_op = 'INSERT' or (new.starts_at, new.ends_at, new.meeting_type, new.host_id, new.participants, new.all_day) is distinct from (old.starts_at, old.ends_at, old.meeting_type, old.host_id, old.participants, old.all_day)) then
      if new.starts_at is null then raise exception 'From is required.' using errcode = 'P0001'; end if;
      if new.all_day then new.starts_at := date_trunc('day', new.starts_at); new.ends_at := date_trunc('day', coalesce(new.ends_at, new.starts_at)); end if;
      if new.ends_at is null then raise exception 'To is required.' using errcode = 'P0001'; end if;
      if new.ends_at < new.starts_at then raise exception '"To" must be after "From".' using errcode = 'P0001'; end if;
      if new.meeting_type = '' then raise exception 'Type is required.' using errcode = 'P0001'; end if;
      new.host_id := private.crm_assignee_check(new.host_id, case when tg_op = 'UPDATE' then old.host_id end, tg_op = 'INSERT', 'host');
      new.owner_id := new.host_id; new.occurred_on := new.starts_at::date; new.status := 'done';
      select coalesce(array_agg(distinct x), '{}') into new.participants from unnest(new.participants) x;
    elsif new.kind <> 'meeting' then
      new.owner_id := coalesce(new.owner_id, private.effective_uid()); new.occurred_on := coalesce(new.occurred_on, private.office_today());
      if new.occurred_on > private.office_today() then raise exception 'The date cannot be in the future.' using errcode = 'P0001'; end if; end if;
    if tg_op = 'INSERT' then new.created_by := coalesce(private.effective_uid(), new.created_by); end if;
    return new; end if;
  return new;
end
$crm_row_guard$;

create or replace function private.crm_task_repeat()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $crm_task_repeat$
declare v_due date;
begin
  if new.kind = 'task' and new.status = 'Completed' and not new.cancelled and old.status <> 'Completed' and new.repeat_every <> '' and new.due_date is not null then
    v_due := private.crm_next_due(new.due_date, new.repeat_every, new.repeat_anchor_day);
    if v_due is not null and (new.repeat_until is null or v_due <= new.repeat_until) then
      insert into public.crm_activities (entity, entity_id, kind, subject, body, status, due_date, owner_id, priority, reminder, reminder_at, repeat_every, repeat_until, repeat_anchor_day, repeat_of, created_by)
        values (new.entity, new.entity_id, 'task', new.subject, new.body, 'Not Started', v_due, new.owner_id, new.priority, new.reminder,
          case when new.reminder then new.reminder_at + (v_due - new.due_date) * interval '1 day' end, new.repeat_every, new.repeat_until, coalesce(new.repeat_anchor_day, extract(day from new.due_date)::int), new.id, coalesce(private.effective_uid(), new.created_by));
    end if;
  end if;
  return null;
end
$crm_task_repeat$;

drop trigger if exists crm_activities_guard on public.crm_activities;
create trigger crm_activities_guard before insert or delete or update on public.crm_activities
  for each row execute function private.crm_row_guard();
drop trigger if exists crm_activities_repeat on public.crm_activities;
create trigger crm_activities_repeat after update on public.crm_activities
  for each row execute function private.crm_task_repeat();
