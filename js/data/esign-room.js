/* DocuSign-style signing (ESIGN-ROOM, John Coester, Dec 10 2026: "the signing should act just like docusign or any other signing system ...
 * the link will take them where to sign"). Rules shared by the signing page, the demo data and the tests. Mirrored by the database file
 * supabase/migrations/20261210200000_esign_room.sql (public.esign_room_* functions) and the esign-room edge function.
 *
 *  - The "please sign" email carries a long random access link: #/sign/<token>. The token is 43 url-safe characters (32 random bytes).
 *    Only its SHA-256 is stored. It works for that one signer until they sign or decline, the request is cancelled, or it expires.
 *    Like DocuSign's email check, the email itself is the identity check on this path, so there is no 6-digit code.
 *  - A signer who is signed in and opens their Sign task gets a fresh link for themselves and goes straight in too.
 *  - Fields (Sign here, Initial here, Date) sit on the PDF pages. Places are fractions of the page (0..1, from the top-left corner), so they
 *    land on the same spot at any screen size. When staff place none, each signer gets a signature box and a date box at the end of the last page.
 */
export const ROOM_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
export const ROOM_TOKEN_DAYS = 30;
export const FIELD_KINDS = { signature: 'Sign here', initial: 'Initial here', date: 'Date signed' };
export const FIELD_SIZES = { signature: { w: 0.30, h: 0.055 }, initial: { w: 0.10, h: 0.045 }, date: { w: 0.18, h: 0.035 } };
export const MAX_FIELDS = 60;
export const ROOM_CONSENT_TEXT = 'I agree to use electronic records and signatures.';
export const ROOM_ADOPT_TEXT = 'By selecting Adopt and Sign, I agree that the signature and initials will be the electronic representation of my signature and initials for all purposes when I (or my agent) use them on documents, just the same as a pen-and-paper signature or initial.';

const b64url = (bytes) => { let s = ''; bytes.forEach((b) => { s += String.fromCharCode(b); }); return globalThis.btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export function newRoomToken() { const b = new Uint8Array(32); globalThis.crypto.getRandomValues(b); return b64url(b); }
export const roomLink = (base, token) => `${String(base || '').replace(/[#/]+$/, '')}/#/sign/${token}`;
export const isRoomToken = (t) => ROOM_TOKEN_RE.test(String(t || ''));

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Number(n) || 0));
const r4 = (n) => Math.round(n * 10000) / 10000;
// one placed field, checked and squeezed onto the page; null when it cannot be used
export function cleanField(f, pageCount) {
  if (!f || !FIELD_KINDS[f.kind]) return null;
  const page = Math.trunc(Number(f.page)); if (!(page === 0 || (page >= 1 && page <= (pageCount || 9999)))) return null;   // 0 = the last page
  const size = FIELD_SIZES[f.kind]; const w = clamp(f.w || size.w, 0.04, 0.9); const h = clamp(f.h || size.h, 0.02, 0.3);
  return { kind: f.kind, page, x: r4(clamp(f.x, 0, 1 - w)), y: r4(clamp(f.y, 0, 1 - h)), w: r4(w), h: r4(h), required: f.required !== false, signerId: f.signerId };
}
// the boxes a signer gets when staff placed none: signature + date at the end of the last page, one row per signer.
// page 0 means "the last page": the server does not count pages; the signing page and the signed copy put it on the last one.
export function defaultFields(signerIds, pageCount = 0) {
  const n = Math.max(0, Number(pageCount) || 0); const rows = signerIds.length; const rowH = Math.min(0.1, 0.36 / Math.max(rows, 1));
  return signerIds.flatMap((id, i) => { const y = Math.min(0.9, 1 - 0.08 - (rows - i) * rowH);
    return [{ signerId: id, kind: 'signature', page: n, x: 0.08, y: r4(y), ...FIELD_SIZES.signature, required: true },
      { signerId: id, kind: 'date', page: n, x: 0.62, y: r4(y + 0.015), ...FIELD_SIZES.date, required: true }]; });
}
// reading order: page, then top to bottom, then left to right
export const pageOf = (f, pageCount) => (f.page === 0 ? pageCount : f.page);
export const fieldOrder = (a, b) => ((a.page || 1e4) - (b.page || 1e4)) || (Math.round(a.y * 100) - Math.round(b.y * 100)) || (a.x - b.x);
// how far along the signer is; next = the first required field still empty after `afterId` (wrapping round)
export function progress(fields, values, afterId = null) {
  const list = [...fields].sort(fieldOrder); const done = (f) => !!(values && values[f.id]);
  const req = list.filter((f) => f.required); const left = req.filter((f) => !done(f));
  let next = null;
  if (left.length) { const at = afterId ? list.findIndex((f) => f.id === afterId) : -1; next = list.slice(at + 1).find((f) => f.required && !done(f)) || left[0]; }
  return { total: req.length, done: req.length - left.length, left: left.length, next, complete: left.length === 0 };
}
export const initialsOf = (name) => String(name || '').trim().split(/\s+/).filter(Boolean).map((p) => p[0].toUpperCase()).join('').slice(0, 4);
export const todayText = (d = new Date()) => d.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' });
// what the finish call sends: every required field has a value, dates are dates, pictures are PNGs
export function checkFinish({ fields, values, typedName, initials, signatureImage, initialsImage, consent }) {
  if (!consent) return 'Tick "I agree to use electronic records and signatures" and press Continue first.';
  if (!String(typedName || '').trim()) return 'Adopt your signature first: press any Sign here tag.';
  const p = progress(fields, values); if (!p.complete) return `${p.left} required ${p.left === 1 ? 'field is' : 'fields are'} still empty. Press Next to go to ${p.left === 1 ? 'it' : 'the next one'}.`;
  const png = (s) => typeof s === 'string' && s.startsWith('data:image/png;base64,') && s.length >= 200 && s.length <= 200000;
  if (fields.some((f) => f.kind === 'signature') && !png(signatureImage)) return 'Your signature did not come through. Press a Sign here tag and adopt it again.';
  if (fields.some((f) => f.kind === 'initial') && (!png(initialsImage) || !String(initials || '').trim())) return 'Your initials did not come through. Press an Initial here tag and adopt them again.';
  return '';
}
