-- Rollback for 20261211030000_esign_room_fields.sql (ESIGN-ROOM-2). Puts back the part-1 versions of the signing functions,
-- removes Text boxes and labels, and drops esign_request_fields. Requests sent with placed boxes keep their other boxes.
drop function if exists public.esign_request_fields(uuid, uuid[], text, text, text, text, boolean, jsonb);
drop function if exists private.rpc_esign_request_fields(uuid, uuid[], text, text, text, text, boolean, jsonb);
delete from public.signature_fields where kind = 'text';
alter table public.signature_fields drop constraint if exists signature_fields_label_check;
alter table public.signature_fields drop column if exists label;
alter table public.signature_fields drop constraint if exists signature_fields_kind_check;
alter table public.signature_fields add constraint signature_fields_kind_check check (kind in ('signature', 'initial', 'date'));
create or replace function private.esign_room_fields(p_request uuid, p_profile uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $fn$
declare res jsonb; n integer; i integer; row_h numeric; y numeric;
begin
  select jsonb_agg(jsonb_build_object('id', f.id::text, 'kind', f.kind, 'page', f.page, 'x', f.x, 'y', f.y, 'w', f.w, 'h', f.h, 'required', f.required)
                   order by f.page, f.y, f.x) into res
    from public.signature_fields f where f.request_id = p_request and f.profile_id = p_profile;
  if res is not null then return res; end if;
  select count(*), count(*) filter (where z.role_label < s.role_label or (z.role_label = s.role_label and z.profile_id < s.profile_id))
    into n, i from public.signature_signers z, public.signature_signers s
   where z.request_id = p_request and s.request_id = p_request and s.profile_id = p_profile;
  n := greatest(n, 1); row_h := least(0.1, 0.36 / n); y := round(least(0.9, 1 - 0.08 - (n - i) * row_h), 4);
  return jsonb_build_array(
    jsonb_build_object('id', 'default-signature', 'kind', 'signature', 'page', 0, 'x', 0.08, 'y', y, 'w', 0.30, 'h', 0.055, 'required', true),
    jsonb_build_object('id', 'default-date', 'kind', 'date', 'page', 0, 'x', 0.62, 'y', round(y + 0.015, 4), 'w', 0.18, 'h', 0.035, 'required', true));
end $fn$;

create or replace function private.esign_room_finish(p_token text, p jsonb, p_ip text, p_ua text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, extensions as $fn$
declare f record; q public.signature_requests; s public.signature_signers; e public.signature_evidence; fields jsonb; fld jsonb; vals jsonb; kept jsonb := '{}'::jsonb;
        nm text := left(btrim(coalesce(p ->> 'typedName', '')), 80); ini text := left(btrim(coalesce(p ->> 'initials', '')), 4); v_method text := coalesce(p ->> 'method', '');
        sig text := coalesce(p ->> 'signatureImage', ''); inimg text := nullif(coalesce(p ->> 'initialsImage', ''), ''); consent timestamptz; docname text; full_name text; v text; all_done boolean;
begin
  perform private.assert_esign_service();
  f := private.esign_room_find(p_token);
  if f.state = 'signed' then raise exception 'You already signed this document.' using errcode = 'P0001'; end if;
  if f.state <> 'ready' then raise exception 'This signing link no longer works. Please call C.L.A. Title & Escrow at a phone number you already know.' using errcode = 'P0001'; end if;
  -- row locks: a double press or a second tab is checked one after the other
  select * into s from public.signature_signers z where z.request_id = f.request_id and z.profile_id = f.profile_id for update;
  select * into e from public.signature_evidence x where x.request_id = f.request_id and x.profile_id = f.profile_id for update;
  select * into q from public.signature_requests where id = f.request_id for update;
  if s.status = 'signed' then raise exception 'You already signed this document.' using errcode = 'P0001'; end if;
  if q.status <> 'requested' or s.status <> 'requested' then raise exception 'This document is no longer waiting for your signature.' using errcode = 'P0001'; end if;
  if not private.doc_visible_to(f.profile_id, q.document_id) then raise exception 'This document is no longer available. Please call C.L.A. Title & Escrow.' using errcode = 'P0001'; end if;
  if coalesce(p ->> 'consent', '') <> 'true' then raise exception 'Tick "I agree to use electronic records and signatures" first.' using errcode = 'P0001'; end if;
  if char_length(nm) < 2 then raise exception 'Adopt your signature first: press a Sign here tag.' using errcode = 'P0001'; end if;
  if v_method not in ('typed', 'drawn') then raise exception 'Adopt your signature first: press a Sign here tag.' using errcode = 'P0001'; end if;
  if sig not like 'data:image/png;base64,%' or char_length(sig) < 200 or char_length(sig) > 200000 then
    raise exception 'Your signature did not come through. Press a Sign here tag and adopt it again.' using errcode = 'P0001'; end if;
  fields := private.esign_room_fields(q.id, f.profile_id);
  vals := case when jsonb_typeof(p -> 'values') = 'object' then p -> 'values' else '{}'::jsonb end;
  if exists (select 1 from jsonb_array_elements(fields) x where x ->> 'kind' = 'initial') then
    if ini = '' or inimg is null or inimg not like 'data:image/png;base64,%' or char_length(inimg) < 200 or char_length(inimg) > 200000 then
      raise exception 'Your initials did not come through. Press an Initial here tag and adopt them again.' using errcode = 'P0001'; end if;
  else inimg := null; end if;
  for fld in select * from jsonb_array_elements(fields) loop
    v := vals ->> (fld ->> 'id');
    if v is null or btrim(v) = '' then
      if (fld ->> 'required')::boolean then raise exception 'Some required fields are still empty. Press Next to go to them.' using errcode = 'P0001'; end if;
      continue; end if;
    if fld ->> 'kind' = 'date' then v := left(btrim(v), 20); else v := fld ->> 'kind'; end if;
    kept := kept || jsonb_build_object(fld ->> 'id', v);
  end loop;
  perform private.esign_act_as(f.profile_id);
  consent := private.esign_consented(q.deal_id, f.profile_id);
  if consent is null then
    insert into public.agreement_acks (deal_id, agreement_code, version, profile_id, role_label)
      values (q.deal_id, 'e_consent', (select max(version) from public.agreements where code = 'e_consent'), f.profile_id, s.role_label);
    consent := now();
    perform private.esign_room_event(q.id, f.profile_id, 'consent', 'Agreed to use electronic records and signatures on the signing page', p_ip, p_ua);
  end if;
  full_name := private.person_name(f.profile_id);
  select name into docname from public.documents where id = q.document_id;
  update public.signature_signers
     set status = 'signed', signed_at = now(), typed_name = nm, certificate = 'CLA-' || q.envelope_id || '-' || encode(extensions.gen_random_bytes(4), 'hex')
   where request_id = q.id and profile_id = f.profile_id;
  update public.signature_evidence
     set method = v_method, signature_image = sig, signature_style = case when v_method = 'typed' then left(coalesce(p ->> 'style', ''), 20) end,
         initials = nullif(ini, ''), initials_image = inimg, field_values = kept, consent_at = consent, signed_via = f.via, code_hash = null,
         signer_ip = left(coalesce(p_ip, ''), 64), user_agent = left(coalesce(p_ua, ''), 300)
   where request_id = q.id and profile_id = f.profile_id;
  perform private.esign_room_event(q.id, f.profile_id, 'signed', full_name || ' (' || s.role_label || ') signed ' || jsonb_array_length(fields) || ' box(es) as "' || nm || '" by '
    || case when v_method = 'drawn' then 'drawing' else 'adopting a typed' end || ' signature, opened from the ' || f.via
    || ' (consent given ' || to_char(consent at time zone 'America/New_York', 'Mon DD, YYYY HH12:MI AM') || ' ET)', p_ip, p_ua);
  perform set_config('cla.sign_rpc', 'on', true);
  update public.tasks set status = 'done', completed_at = now(), completed_by = f.profile_id where id = s.task_id;
  perform set_config('cla.sign_rpc', 'off', true);
  all_done := not exists (select 1 from public.signature_signers where request_id = q.id and status <> 'signed');
  if all_done then
    update public.signature_requests set status = 'signed', completed_at = now() where id = q.id;
    perform private.esign_room_event(q.id, null, 'completed', 'Every signer has signed', '', '');
  end if;
  perform private.log_activity(q.deal_id, 'signature.signed', 'document', q.document_id, full_name || ' (' || s.role_label || ') signed ' || coalesce(docname, 'a document'));
  perform private.notify(array[q.requested_by], 'task', q.deal_id, full_name || ' signed ' || coalesce(docname, 'a document') || case when all_done then ' - all signatures in' else '' end,
    '#/deals/' || q.deal_id || '/documents');
  return jsonb_build_object('ok', true, 'allSigned', all_done, 'status', case when all_done then 'signed' else 'requested' end);
end $fn$;
