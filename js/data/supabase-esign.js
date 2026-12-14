/* [SUPABASE] CLA E-SIGN (ESIGN-1, John Coester, Dec 9 2026). Same names and shapes as mock-part-esign.js. Every call goes through a public.esign_*
 * function (supabase/migrations/20261209190000_esign_cla.sql): the database checks who may do what, keeps the permanent signing record, and
 * queues the signing-code email in the outbox (sent from the file's processor's Gmail, like every portal email). */
import { ESIGN_LABEL } from './esign.js?v=202612091200';

const agent = () => (globalThis.navigator && navigator.userAgent ? String(navigator.userAgent).slice(0, 300) : '');
const camel = (o) => Array.isArray(o) ? o.map(camel) : o && typeof o === 'object'
  ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), camel(v)])) : o;

// ESIGN-ROOM (John, Dec 10 2026): the DocuSign-style signing page talks to the esign-room edge function. The signer has no portal session;
// the link's token is the credential. The publishable key only identifies the project (no service-role key here).
const ROOM_ERR = 'This signing link is not valid. Please call C.L.A. Title & Escrow at a phone number you already know.';
async function room(sb, body) {
  const base = String(sb.supabaseUrl || '').replace(/\/$/, ''); const key = sb.supabaseKey;
  if (!base || !key) throw new Error(ROOM_ERR);
  let res;
  try { res = await fetch(base + '/functions/v1/esign-room', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key, Authorization: 'Bearer ' + key }, body: JSON.stringify(body) }); }
  catch (e) { throw new Error('The signing page could not reach CLA Title. Check your internet connection and try again.'); }
  let payload = {}; try { payload = await res.json(); } catch { payload = {}; }
  if (!res.ok || !payload.ok) throw new Error((payload && payload.error) || ROOM_ERR);
  return payload;
}

export function esignSupabase({ sb, ok }) {
  return {
    async openSigningRoom(token) { return (await room(sb, { action: 'open', token })).view; },
    async signingRoomPdf(token) { return { url: (await room(sb, { action: 'pdf', token })).url }; },
    async finishSigningRoom(token, payload) { return (await room(sb, { action: 'finish', token, payload })).result; },
    async declineSigningRoom(token, reason) { await room(sb, { action: 'decline', token, reason }); return true; },
    async hopSigningRoom(token, requestId) { return (await room(sb, { action: 'hop', token, requestId })).token; },   // ESIGN-LIST
    // ESIGN-DONE: the Completed email link (#/signed/<token>) and a completed request from a signing link; each gives a 60-second link to the PDF
    async openCompletedDocument(token) { const r = await room(sb, { action: 'done', token }); return { view: r.view, url: r.url || null }; },
    async completedSigningPdf(token, requestId = null) { const r = await room(sb, { action: 'donepdf', token, ...(requestId ? { requestId } : {}) }); return { name: r.name, url: r.url }; },
    async signingRoomTokenForTask(taskId) { return ok(await sb.rpc('esign_room_token', { p_task: taskId })); },
    async listSignatureCandidates(docId) { return camel(ok(await sb.rpc('esign_candidates', { p_doc: docId })) || []); },
    // FF-123: everyone on the order who can be asked to sign (logins or not, spouses, lenders), with role tags
    async listSignatureRecipients(docId) { return camel(ok(await sb.rpc('esign_recipients', { p_doc: docId })) || []); },
    async requestSignature(docId, { signerIds, recipients = null, signingOrder = false, message = '', docSha256 = null, docKind = 'document', altaFingerprint = null, lenderConfirmed = false, fields = null } = {}) {
      // FF-123: recipients picked per field (Order Contacts, typed in) and the optional signing order: one call makes the request, signers and boxes
      if (Array.isArray(recipients)) {
        const boxes = Array.isArray(fields) ? fields.map((f) => ({ signer: f.signerId, kind: f.kind, page: f.page, x: f.x, y: f.y, w: f.w, h: f.h, required: f.required !== false, label: f.label || '' })) : [];
        const id = ok(await sb.rpc('esign_send', { p_doc: docId, p_recipients: recipients, p_message: message || '', p_doc_sha256: docSha256, p_doc_kind: docKind || 'document',
          p_alta_fingerprint: altaFingerprint || null, p_lender_confirmed: !!lenderConfirmed, p_fields: boxes, p_signing_order: !!signingOrder }));
        return { id };
      }
      const args = { p_doc: docId, p_signers: Array.isArray(signerIds) ? signerIds : [], p_message: message || '', p_doc_sha256: docSha256,
        p_doc_kind: docKind || 'document', p_alta_fingerprint: altaFingerprint || null, p_lender_confirmed: !!lenderConfirmed };
      // ESIGN-ROOM-2: placed boxes go in the same call, so the request and its boxes are saved together
      const list = Array.isArray(fields) ? fields.map((f) => ({ signer: f.signerId, kind: f.kind, page: f.page, x: f.x, y: f.y, w: f.w, h: f.h, required: f.required !== false, label: f.label || '' })) : [];
      const id = ok(list.length ? await sb.rpc('esign_request_fields', { ...args, p_fields: list }) : await sb.rpc('esign_request', args));
      return { id };
    },
    async listSignatureRequests(dealId) { return ok(await sb.rpc('esign_list', { p_deal: dealId })) || []; },
    async getSigningView({ requestId = null, taskId = null } = {}) { return ok(await sb.rpc('esign_view', { p_request: requestId, p_task: taskId })); },
    async sendSigningCode(requestId) { return ok(await sb.rpc('esign_send_code', { p_request: requestId, p_user_agent: agent() })); },
    async signDocument(requestId, { code, typedName, method, image, adopt } = {}) {
      const r = ok(await sb.rpc('esign_sign', { p_request: requestId, p_code: String(code || ''), p_typed_name: typedName || '', p_method: method || '', p_image: image || '',
        p_adopt: adopt === true || adopt === 'on' || adopt === 'true', p_user_agent: agent() }));
      if (!r || r.ok === false) throw new Error((r && r.error) || 'The signature was not saved. Please try again.');
      return r;
    },
    async declineSignature(requestId, reason) { ok(await sb.rpc('esign_decline', { p_request: requestId, p_reason: reason || '', p_user_agent: agent() })); return true; },
    async getSignatureCertificate(requestId) { return ok(await sb.rpc('esign_certificate', { p_request: requestId })); },
    async attachSignedCopy(requestId, documentId) { ok(await sb.rpc('esign_attach_signed', { p_request: requestId, p_document: documentId })); return true; },
    async cancelSignatureRequest(id) { ok(await sb.rpc('cancel_signature_request', { p_request: id })); return true; },
    esignLabel: ESIGN_LABEL,
  };
}
