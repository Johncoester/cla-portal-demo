-- ESIGN-ROOM-2 (John Coester, Dec 10 2026: "the signing should act just like docusign"; part 2 of 3): staff place Sign here, Initial here,
-- Date signed and Text boxes on any page for each signer before sending (DocuSign's prepare step).
--  * signature_fields gains kind 'text' and an optional label (what the signer sees on a Text box, at most 60 characters).
--  * public.esign_request_fields(...same as esign_request..., p_fields jsonb): checks every box, makes the request with esign_request (same
--    rules, Sign tasks, please-sign emails) and saves the boxes in the same transaction. Every signer must have at least one Sign here box.
--    Boxes: at most 60; signer must be one of the signers; page 1..2000; x, y, w, h fractions of the page that stay on the page.
--  * The signing page returns each box's label; Finish keeps up to 100 characters typed into a Text box.
-- No new table access: signature_fields stays closed to every role (only security definer functions read and write it).
-- Rollback: supabase/rollbacks/20261211000000_esign_room_fields.sql. Safe to apply twice.

alter table public.signature_fields add column if not exists label text;
alter table public.signature_fields drop constraint if exists signature_fields_kind_check;
alter table public.signature_fields add constraint signature_fields_kind_check check (kind in ('signature', 'initial', 'date', 'text'));
alter table public.signature_fields drop constraint if exists signature_fields_label_check;
alter table public.signature_fields add constraint signature_fields_label_check check (label is null or char_length(label) <= 60);

-- the boxes one signer fills, now with the Text box label
create or replace function private.esign_room_fields(p_request uuid, p_profile uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $fn$
declare res jsonb; n integer; i integer; row_h numeric; y numeric;
begin
  select jsonb_agg(jsonb_build_object('id', f.id::text, 'kind', f.kind, 'page', f.page, 'x', f.x, 'y', f.y, 'w', f.w, 'h', f.h, 'required', f.required, 'label', coalesce(f.label, ''))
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

-- Finish keeps the words typed into a Text box (at most 100 characters) and asks for initials only when an initials box is required or used;
-- everything else as in 20261210220000_esign_room.sql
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
  if exists (select 1 from jsonb_array_elements(fields) x where x ->> 'kind' = 'initial' and ((x ->> 'required')::boolean or coalesce(btrim(vals ->> (x ->> 'id')), '') <> '')) then
    if ini = '' or inimg is null or inimg not like 'data:image/png;base64,%' or char_length(inimg) < 200 or char_length(inimg) > 200000 then
      raise exception 'Your initials did not come through. Press an Initial here tag and adopt them again.' using errcode = 'P0001'; end if;
  else inimg := null; end if;
  for fld in select * from jsonb_array_elements(fields) loop
    v := vals ->> (fld ->> 'id');
    if v is null or btrim(v) = '' then
      if (fld ->> 'required')::boolean then raise exception 'Some required fields are still empty. Press Next to go to them.' using errcode = 'P0001'; end if;
      continue; end if;
    if fld ->> 'kind' = 'date' then v := left(btrim(v), 20); elsif fld ->> 'kind' = 'text' then v := left(btrim(v), 100); else v := fld ->> 'kind'; end if;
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

-- staff send a request with the boxes they placed (one transaction: the request, Sign tasks, emails and boxes are saved together or not at all)
create or replace function private.rpc_esign_request_fields(p_doc uuid, p_signers uuid[], p_message text, p_doc_sha256 text, p_doc_kind text,
  p_alta_fingerprint text, p_lender_confirmed boolean, p_fields jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare r uuid; fld jsonb; boxes jsonb := '[]'::jsonb; who uuid; k text; pg integer; bx numeric; by_ numeric; bw numeric; bh numeric; lbl text; req boolean; missing text;
begin
  if p_fields is null or jsonb_typeof(p_fields) <> 'array' or jsonb_array_length(p_fields) = 0 then
    return private.rpc_esign_request(p_doc, p_signers, p_message, p_doc_sha256, p_doc_kind, p_alta_fingerprint, p_lender_confirmed); end if;
  if jsonb_array_length(p_fields) > 60 then raise exception 'Use at most 60 fields.' using errcode = 'P0001'; end if;
  for fld in select * from jsonb_array_elements(p_fields) loop
    begin
      who := (fld ->> 'signer')::uuid; k := fld ->> 'kind'; pg := (fld ->> 'page')::integer;
      bx := (fld ->> 'x')::numeric; by_ := (fld ->> 'y')::numeric; bw := (fld ->> 'w')::numeric; bh := (fld ->> 'h')::numeric;
      req := coalesce((fld ->> 'required')::boolean, true);
    exception when others then raise exception 'A field could not be read. Place it again.' using errcode = 'P0001';
    end;
    if who is null or not (who = any (coalesce(p_signers, '{}'::uuid[]))) then raise exception 'A field belongs to someone who is not signing. Remove it or pick them again.' using errcode = 'P0001'; end if;
    if k is null or k not in ('signature', 'initial', 'date', 'text') then raise exception 'A field could not be read. Place it again.' using errcode = 'P0001'; end if;
    if pg is null or pg < 1 or pg > 2000 then raise exception 'A field is not on a page of the document. Place it again.' using errcode = 'P0001'; end if;
    if bx is null or by_ is null or bw is null or bh is null or bx < 0 or by_ < 0 or bw < 0.02 or bh < 0.015 or bw > 0.95 or bh > 0.3 or bx + bw > 1 or by_ + bh > 1 then
      raise exception 'A field is off the edge of the page. Move it back onto the page.' using errcode = 'P0001'; end if;
    -- signature and date boxes are always required (a signer cannot skip signing); initials and text may be optional
    if k in ('signature', 'date') then req := true; end if;
    lbl := case when k = 'text' then nullif(left(btrim(coalesce(fld ->> 'label', '')), 60), '') end;
    boxes := boxes || jsonb_build_array(jsonb_build_object('signer', who, 'kind', k, 'page', pg, 'x', round(bx, 4), 'y', round(by_, 4), 'w', round(bw, 4), 'h', round(bh, 4), 'required', req, 'label', lbl));
  end loop;
  select string_agg(private.person_name(s), ', ') into missing from unnest(p_signers) s
   where not exists (select 1 from jsonb_array_elements(boxes) b where (b ->> 'signer')::uuid = s and b ->> 'kind' = 'signature');
  if missing is not null then raise exception 'Place a Sign here box for %.', missing using errcode = 'P0001'; end if;
  r := private.rpc_esign_request(p_doc, p_signers, p_message, p_doc_sha256, p_doc_kind, p_alta_fingerprint, p_lender_confirmed);
  insert into public.signature_fields (request_id, profile_id, kind, page, x, y, w, h, required, label)
    select r, (b ->> 'signer')::uuid, b ->> 'kind', (b ->> 'page')::integer, (b ->> 'x')::numeric, (b ->> 'y')::numeric, (b ->> 'w')::numeric, (b ->> 'h')::numeric,
           (b ->> 'required')::boolean, b ->> 'label'
      from jsonb_array_elements(boxes) b;
  return r;
end $fn$;

create or replace function public.esign_request_fields(p_doc uuid, p_signers uuid[], p_message text default '', p_doc_sha256 text default null, p_doc_kind text default 'document',
  p_alta_fingerprint text default null, p_lender_confirmed boolean default false, p_fields jsonb default '[]'::jsonb) returns uuid
language plpgsql set search_path to pg_catalog, public as $fn$ begin return private.rpc_esign_request_fields(p_doc, p_signers, p_message, p_doc_sha256, p_doc_kind, p_alta_fingerprint, p_lender_confirmed, p_fields); end $fn$;

revoke all on function private.rpc_esign_request_fields(uuid, uuid[], text, text, text, text, boolean, jsonb) from public, anon;
revoke all on function public.esign_request_fields(uuid, uuid[], text, text, text, text, boolean, jsonb) from public, anon;
grant execute on function private.rpc_esign_request_fields(uuid, uuid[], text, text, text, text, boolean, jsonb) to authenticated;
grant execute on function public.esign_request_fields(uuid, uuid[], text, text, text, text, boolean, jsonb) to authenticated;

-- self-check
do $chk$ begin
  if not exists (select 1 from pg_constraint where conname = 'signature_fields_kind_check' and pg_get_constraintdef(oid) like '%text%') then raise exception 'esign_room_fields: kind check not updated'; end if;
  if has_table_privilege('authenticated', 'public.signature_fields', 'select') or has_table_privilege('anon', 'public.signature_fields', 'select') then raise exception 'esign_room_fields: signature_fields must stay closed'; end if;
  if has_function_privilege('anon', 'public.esign_request_fields(uuid, uuid[], text, text, text, text, boolean, jsonb)', 'execute') then raise exception 'esign_room_fields: anon must not send requests'; end if;
end $chk$;
