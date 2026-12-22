-- MF-178 (Matt Landsberg, 'Portal Test Feedback Dec 22', Gmail 1a29eaf7466c95e0, 11:56 AM ET Dec 22; confirmed 1:56 PM ET,
-- Gmail 1a29f1ce7245feea: "yes. If anything is incomplete, don't complete the milestone. The processor can choose to
-- manually complete it."). Tracker row 708.
-- When every task of the buyer's side on a file is completed, the "Buyer Info Received" milestone (stored index 2) is
-- checked automatically. Same for the seller's side and "Seller Info Received" (stored index 3).
-- One AFTER INSERT / UPDATE OF status / DELETE trigger on public.tasks calls private.mf178_auto_info_milestones, so every
-- path that finishes a task is covered (client completes, staff completes for them, forms, signature tasks, e-sign,
-- participant removal cancelling tasks). The function locks the file row, so two tasks finished at the same moment
-- complete the milestone once. No table, column, policy or existing function is changed. No backfill. No notification or
-- email is sent. Needs Rule 27 review (database trigger).
-- NOT applied by this commit. TEST only, after merge. Never production. Never reapply.
-- Rollback: supabase/rollbacks/20261222190000_mf178_auto_info_milestones.sql

begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';
set local search_path = pg_catalog, public;

do $guard$
begin
  if to_regclass('public.tasks') is null or to_regclass('public.deals') is null or to_regclass('public.activity_log') is null then
    raise exception 'drift: public.tasks, public.deals or public.activity_log is missing';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'deals' and column_name = 'milestones_done') then
    raise exception 'drift: public.deals.milestones_done is missing';
  end if;
  if to_regprocedure('private.log_activity(uuid, text, text, uuid, text)') is null then
    raise exception 'drift: private.log_activity is missing';
  end if;
end $guard$;

-- Same reading of a stored set as js/data/milestones.js parseMilestones: an 11-step set as saved; a Closed file with no
-- saved set is all done; otherwise the linear stage, inclusive (step i done when i <= stage).
create or replace function private.mf178_milestones(p_done jsonb, p_stage integer, p_status text)
returns boolean[]
language plpgsql
immutable
set search_path to pg_catalog, public
as $$
declare v boolean[] := '{}'; i integer;
begin
  if p_done is not null and jsonb_typeof(p_done) = 'array' and jsonb_array_length(p_done) = 11 then
    for i in 0..10 loop v := v || coalesce((p_done -> i) = 'true'::jsonb, false); end loop;
    return v;
  end if;
  if p_done is not null and jsonb_typeof(p_done) = 'array' and jsonb_array_length(p_done) = 10 then
    -- pre-MF-123 set: insert Seller Info Received at index 3
    for i in 0..2 loop v := v || coalesce((p_done -> i) = 'true'::jsonb, false); end loop;
    v := v || (p_status = 'Closed' or not exists (select 1 from jsonb_array_elements(p_done) e where e is distinct from 'true'::jsonb));
    for i in 3..9 loop v := v || coalesce((p_done -> i) = 'true'::jsonb, false); end loop;
    return v;
  end if;
  if p_status = 'Closed' then
    return array_fill(true, array[11]);
  end if;
  for i in 0..10 loop v := v || (i <= greatest(0, least(10, coalesce(p_stage, 0)))); end loop;
  return v;
end $$;

-- Check one side's milestone when that side has at least one task that is not cancelled and none of its tasks is still
-- open (todo, in_progress, blocked). Never unchecks anything. Returns the (possibly updated) set.
create or replace function private.mf178_check_side(p_deal uuid, p_role text, p_index integer, p_label text, p_side text, p_set boolean[])
returns boolean[]
language plpgsql
security definer
set search_path to pg_catalog, public, extensions
as $$
declare v_total integer; v_open integer; v_stage integer;
begin
  if p_set[p_index + 1] then return p_set; end if;
  select count(*) filter (where t.status <> 'cancelled'),
         count(*) filter (where t.status in ('todo', 'in_progress', 'blocked'))
    into v_total, v_open
    from public.tasks t
   where t.deal_id = p_deal and t.assigned_role = p_role;
  if v_total = 0 or v_open > 0 then return p_set; end if;
  p_set[p_index + 1] := true;
  select max(i) into v_stage from generate_subscripts(p_set, 1) s(i) where p_set[i];
  update public.deals
     set milestones_done = to_jsonb(p_set),
         stage = greatest(0, coalesce(v_stage, 1) - 1)
   where id = p_deal;
  perform private.log_activity(p_deal, 'stage.changed', 'deal', p_deal,
    p_label || ' checked automatically: all ' || p_side || ' tasks are completed');
  return p_set;
end $$;

create or replace function private.mf178_auto_info_milestones()
returns trigger
language plpgsql
security definer
set search_path to pg_catalog, public, extensions
as $$
declare
  v_deal uuid; v_roles text[] := '{}'; r record; v_set boolean[]; v_role text;
begin
  if tg_op = 'DELETE' then
    -- a removed open task can leave the rest of its side completed
    if old.assigned_role in ('Client-Buyer', 'Client-Seller') and old.status in ('todo', 'in_progress', 'blocked') then
      v_deal := old.deal_id; v_roles := array[old.assigned_role];
    end if;
  elsif tg_op = 'INSERT' then
    if new.assigned_role in ('Client-Buyer', 'Client-Seller') and new.status in ('done', 'cancelled') then
      v_deal := new.deal_id; v_roles := array[new.assigned_role];
    end if;
  else
    if new.status is distinct from old.status then
      -- a task finished or cancelled
      if new.status in ('done', 'cancelled') and new.assigned_role in ('Client-Buyer', 'Client-Seller') then
        v_deal := new.deal_id; v_roles := array[new.assigned_role];
      end if;
      -- a task moved to the other client side and already finished
      if old.assigned_role is distinct from new.assigned_role and old.assigned_role in ('Client-Buyer', 'Client-Seller')
         and old.status in ('todo', 'in_progress', 'blocked') then
        v_deal := new.deal_id; v_roles := v_roles || old.assigned_role;
      end if;
    elsif new.assigned_role is distinct from old.assigned_role or new.deal_id is distinct from old.deal_id then
      -- an open task moved away from a side can leave that side completed
      if old.assigned_role in ('Client-Buyer', 'Client-Seller') and old.status in ('todo', 'in_progress', 'blocked') then
        v_deal := old.deal_id; v_roles := array[old.assigned_role];
      end if;
    end if;
  end if;
  if v_deal is null or cardinality(v_roles) = 0 then return null; end if;

  -- Lock the file first so concurrent task completions on the same file run one after the other and see each other.
  select * into r from public.deals where id = v_deal for update;
  if not found or r.status in ('Closed', 'Cancelled') then return null; end if;
  v_set := private.mf178_milestones(r.milestones_done, r.stage, r.status);
  foreach v_role in array v_roles loop
    if v_role = 'Client-Buyer' then
      v_set := private.mf178_check_side(v_deal, 'Client-Buyer', 2, 'Buyer Info Received', 'buyer', v_set);
    elsif v_role = 'Client-Seller' then
      v_set := private.mf178_check_side(v_deal, 'Client-Seller', 3, 'Seller Info Received', 'seller', v_set);
    end if;
  end loop;
  return null;
end $$;

revoke all on function private.mf178_milestones(jsonb, integer, text) from public, anon, authenticated;
revoke all on function private.mf178_check_side(uuid, text, integer, text, text, boolean[]) from public, anon, authenticated;
revoke all on function private.mf178_auto_info_milestones() from public, anon, authenticated;

drop trigger if exists zz_mf178_auto_info_milestones on public.tasks;
create trigger zz_mf178_auto_info_milestones
  after insert or delete or update of status, assigned_role, deal_id on public.tasks
  for each row execute function private.mf178_auto_info_milestones();

do $readback$
begin
  if not exists (select 1 from pg_trigger where tgrelid = 'public.tasks'::regclass and tgname = 'zz_mf178_auto_info_milestones' and tgenabled = 'O') then
    raise exception 'readback: zz_mf178_auto_info_milestones is missing';
  end if;
end $readback$;

commit;
