// esign-room: the DocuSign-style signing page's server side (ESIGN-ROOM, John Coester, Dec 10 2026).
// verify_jwt MUST be false: the signer opens the emailed link without a portal session; the link's token is the credential.
// Deploy (TEST only): supabase functions deploy esign-room --no-verify-jwt --project-ref aqcervntopidtcazcmlv
// The service-role key stays in this function's environment. It only calls public.service_esign_room_* (service role only) and makes a
// 60-second download link for the one document a valid link belongs to (bucket deal-documents).
// ESIGN-DONE: when the last signer finishes it makes the completed PDF (esign-done-pdf.js, an exact copy of js/data/esign-done-pdf.js, with
// pdf-lib), uploads it to deal-documents/<order>/<new document>/completed.pdf and saves it through service_esign_done_save.
// Deploy files: index.ts, logic.mjs, esign-done-pdf.js.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import * as PDFLib from 'npm:pdf-lib@1.17.1';
import { handleRoom, makeComplete } from './logic.mjs';
import { completedPdf } from './esign-done-pdf.js';

const url = Deno.env.get('SUPABASE_URL') ?? '';
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const rpc = async (fn: string, args: Record<string, unknown>) => { const r = await admin.rpc(fn, args); if (r.error) throw { code: r.error.code, message: r.error.message }; return r.data; };

async function sha256(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Bytes(bytes: Uint8Array) {
  const buf = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const bucket = () => admin.storage.from('deal-documents');
const complete = makeComplete({
  rpc,
  download: async (path: string) => { const r = await bucket().download(path); if (r.error || !r.data) throw { code: 'P0001', message: 'The original document could not be read.' }; return new Uint8Array(await r.data.arrayBuffer()); },
  upload: async (path: string, bytes: Uint8Array) => { const r = await bucket().upload(path, bytes, { contentType: 'application/pdf', upsert: false }); if (r.error) throw { code: 'P0001', message: 'The completed document could not be saved.' }; },
  remove: async (path: string) => { await bucket().remove([path]); },
  build: (original: Uint8Array, d: unknown) => completedPdf(PDFLib, original, d),
  sha256Bytes,
  uuid: () => crypto.randomUUID(),
});

Deno.serve((req: Request) => handleRoom(req, {
  sha256,
  gate: async (k: string) => { const r = await admin.rpc('service_esign_room_gate', { p_key: k }); return !r.error && r.data === true; },
  open: (token: string, ip: string, ua: string) => rpc('service_esign_room_open', { p_token: token, p_ip: ip, p_user_agent: ua }),
  doc: (token: string) => rpc('service_esign_room_doc', { p_token: token }),
  signedUrl: async (path: string, seconds: number) => { const r = await admin.storage.from('deal-documents').createSignedUrl(path, seconds); return r.error ? null : r.data.signedUrl; },
  finish: (token: string, payload: unknown, ip: string, ua: string) => rpc('service_esign_room_finish', { p_token: token, p: payload, p_ip: ip, p_user_agent: ua }),
  decline: (token: string, reason: string, ip: string, ua: string) => rpc('service_esign_room_decline', { p_token: token, p_reason: reason, p_ip: ip, p_user_agent: ua }),
  hop: (token: string, requestId: string) => rpc('service_esign_room_hop', { p_token: token, p_request: requestId }),
  complete,
  doneOpen: (token: string, ip: string, ua: string) => rpc('service_esign_done_open', { p_token: token, p_ip: ip, p_user_agent: ua }),
  doneDoc: (token: string, requestId: string | null) => rpc('service_esign_room_done_doc', { p_token: token, p_request: requestId }),
}));
