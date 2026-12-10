/* [SUPABASE] CLA E-SIGN (ESIGN-1, John Coester, Dec 9 2026). Same names and shapes as mock-part-esign.js. Every call goes through a public.esign_*
 * function (supabase/migrations/20261209190000_esign_cla.sql): the database checks who may do what, keeps the permanent signing record, and
 * queues the signing-code email in the outbox (sent from the file's processor's Gmail, like every portal email). */
import { ESIGN_LABEL } from './esign.js?v=202612102330';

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
    async signingRoomTokenForTask(taskId) { return ok(await sb.rpc('esign_room_token', { p_task: taskId })); },
    async listSignatureCandidates(docId) { return camel(ok(await sb.rpc('esign_candidates', { p_doc: docId })) || []); },
    async requestSignature(docId, { signerIds, message = '', docSha256 = null, docKind = 'document', altaFingerprint = null, lenderConfirmed = false } = {}) {
      const id = ok(await sb.rpc('esign_request', { p_doc: docId, p_signers: Array.isArray(signerIds) ? signerIds : [], p_message: message || '', p_doc_sha256: docSha256,
        p_doc_kind: docKind || 'document', p_alta_fingerprint: altaFingerprint || null, p_lender_confirmed: !!lenderConfirmed }));
      return { id };
    },
    async listSignatureRequests(dealId) { return ok(await sb.rpc('esign_list', { p_deal: dealId })) || []; },
    async getSigningView({ requestId = null, taskId = null } = {}) { return ok(await sb.rpc('esign_view', { p_request: requestId, p_task: taskId })); },
    async sendSigningCode(requestId) { return ok(await sb.rpc('esign_send_code', { p_request: requestId, p_user_agent: agent() })); },
    async signDocument(requestId, { code, typedName, method, image, adopt } = {}) {
      const r = ok(await sb.rpc('esign_sign', { p_request: requestId, p_code: String(code || ''), p_typed_name: typedName || '', p_method: method || '', p_image: image || '',
        p_adopt: adopt === true || adopt === 'on' || adopt === 'true', p_user_agent: agent() }));
      if (!r || r.ok === false) { const e = new Error((r && r.error) || 'The signature was not saved. Please try again.'); if (r && r.needCode) e.needCode = true; throw e; }   // needCode: the sign-in is older than 30 minutes, so the page asks for the emailed code
      return r;
    },
    async declineSignature(requestId, reason) { ok(await sb.rpc('esign_decline', { p_request: requestId, p_reason: reason || '', p_user_agent: agent() })); return true; },
    async getSignatureCertificate(requestId) { return ok(await sb.rpc('esign_certificate', { p_request: requestId })); },
    async attachSignedCopy(requestId, documentId) { ok(await sb.rpc('esign_attach_signed', { p_request: requestId, p_document: documentId })); return true; },
    async cancelSignatureRequest(id) { ok(await sb.rpc('cancel_signature_request', { p_request: id })); return true; },
    esignLabel: ESIGN_LABEL,
  };
}
