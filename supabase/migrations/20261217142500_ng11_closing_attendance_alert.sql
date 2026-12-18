-- NG-11, tracker row 688. Nathaly Guerrero (SellerRegistration.mp4, Gmail 1a2847c7dea8a6af), confirmed Dec 17 2026
-- 12:26 PM ET (Gmail 1a2850aa6ce2d098): "alert the processor as soon as the client says they won't attend closing
-- OR picks online settlement. Either answer should trigger it."
-- Adds one AFTER UPDATE OF form_data trigger on public.tasks. When a buyer's or seller's Personal information answers
-- newly show attending_closing = 'No' or settlement_type = 'Online', the file's processor and preprocessor get a bell
-- notification naming the client, their role, the file and what they chose, linked to the task.
-- Re-saving the same answers sends nothing. No table, column, policy or existing function is changed. No backfill.
-- Needs Rule 27 review (who can see what: new notifications for staff).
-- NOT applied by this commit. TEST only, after merge. Never production.
-- Rollback: supabase/rollbacks/20261217142500_ng11_closing_attendance_alert.sql

begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';

create or replace function private.tasks_closing_attendance_alert() returns trigger
language plpgsql security definer set search_path to pg_catalog, public, extensions as $$
declare
  v_old_no boolean; v_old_online boolean; v_new_no boolean; v_new_online boolean;
  v_no boolean; v_online boolean; v_deal public.deals; v_name text; v_who text; v_what text; v_ids uuid[];
begin
  if new.template_code is distinct from 'personal_info' or new.assigned_role not in ('Client-Buyer', 'Client-Seller') then return null; end if;
  if new.form_data is not distinct from old.form_data then return null; end if;
  v_old_no := lower(btrim(coalesce(old.form_data ->> 'attending_closing', ''))) = 'no';
  v_old_online := lower(btrim(coalesce(old.form_data ->> 'settlement_type', ''))) = 'online';
  v_new_no := lower(btrim(coalesce(new.form_data ->> 'attending_closing', ''))) = 'no';
  v_new_online := lower(btrim(coalesce(new.form_data ->> 'settlement_type', ''))) = 'online';
  v_no := v_new_no and not v_old_no;
  v_online := v_new_online and not v_old_online;
  if not (v_no or v_online) then return null; end if;

  select * into v_deal from public.deals where id = new.deal_id;
  if not found then return null; end if;
  v_ids := array_remove(array[v_deal.processor_id, v_deal.preprocessor_user_id], null);
  if coalesce(cardinality(v_ids), 0) = 0 then return null; end if;

  select nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), '') into v_name from public.profiles p where p.id = new.owner_profile_id;
  if v_name is null and new.participant_id is not null then
    select nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), '') into v_name
      from public.deal_participants dp join public.contacts c on c.id = dp.contact_id where dp.id = new.participant_id;
  end if;
  if v_name is null then v_name := nullif(btrim(coalesce(new.form_data ->> 'full_name', '')), ''); end if;

  v_who := case new.assigned_role when 'Client-Seller' then 'Seller' else 'Buyer' end;
  v_what := case when v_no and v_online then 'won''t attend closing and picked online settlement'
                 when v_no then 'won''t attend closing' else 'picked online settlement' end;
  perform private.notify(v_ids, 'task', new.deal_id,
    coalesce(v_name, 'The ' || lower(v_who)) || ' (' || v_who || ') on ' || coalesce(v_deal.file_number, 'a file') || ': ' || v_what
      || '. Please reach out to find out where they will sign.',
    '#/deals/' || new.deal_id || '/tasks/' || new.id);
  return null;
end $$;

revoke all on function private.tasks_closing_attendance_alert() from public, anon, authenticated;

drop trigger if exists tasks_closing_attendance_alert on public.tasks;
create trigger tasks_closing_attendance_alert after update of form_data on public.tasks
for each row execute function private.tasks_closing_attendance_alert();

commit;
