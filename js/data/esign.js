/* CLA E-SIGN (ESIGN-1, John Coester, Dec 9 2026: "Create a esigning platform"). The portal's own signing, no outside service.
 * Replaces the Oct 31 demo provider (Matt, item 13). Mirrored by supabase/migrations/20261209190000_esign_cla.sql.
 *
 * A signature counts (ESIGN Act / UETA) because the portal records all four of these:
 *   consent   the signer accepted "Consent to Electronic Records and Signatures" on the file (agreement e_consent)
 *   intent    they typed or drew a signature and pressed "Adopt and sign" (the adoption wording is printed beside the button)
 *   identity  their own login, plus a 6-digit code emailed to them (15 minutes, 5 tries) unless they signed in to the portal in the last 30
 *             minutes (ESIGN-SIMPLE, John, Dec 10 2026): the database checks that from the signer's own session, and the record says which was used
 *   record    the PDF's SHA-256 fingerprint is kept when it is sent; every step goes into a permanent signing record; the signed copy
 *             (the document plus a certificate page) is saved back to Documents
 * Only PDFs. Wire instructions are never sent for signature. Notarized documents (deeds, deeds of trust) still need a notary. */
export const ESIGN_PROVIDER = 'cla';
export const ESIGN_LABEL = 'CLA Title e-sign';
export const CODE_MINUTES = 15;
export const MOCK_SIGNED_IN_AT_KEY = 'cla-portal-new:signed-in-at:v1';   // demo data only: when the fake person signed in
export const FRESH_LOGIN_MINUTES = 30;   // a portal sign-in this recent replaces the emailed code (decided by the database, not the browser)
export const CODE_TRIES = 5;
export const CODE_RESEND_SECONDS = 60;
export const CODE_MAX_SENDS = 6;
export const MAX_SIGNATURE_CHARS = 200000;
export const DOC_KINDS = { document: 'Document', alta_buyer: "Buyer's ALTA settlement statement", alta_seller: "Seller's ALTA settlement statement" };
export const STATUS_LABELS = { requested: 'Waiting for signatures', signed: 'Signed', cancelled: 'Cancelled', declined: 'Not signed: the signer reported a problem' };
export const SIGNER_LABELS = { requested: 'Waiting', signed: 'Signed', declined: 'Did not sign' };
// typed-signature styles: the typed name is drawn in one of these and kept as a picture, so it looks the same everywhere it is shown
export const SIGNATURE_FONTS = [
  { key: 'script', label: 'Script', css: '"Segoe Script", "Brush Script MT", "Apple Chancery", cursive' },
  { key: 'hand', label: 'Handwriting', css: '"Lucida Handwriting", "Bradley Hand", "Comic Sans MS", cursive' },
  { key: 'classic', label: 'Classic', css: 'Georgia, "Times New Roman", serif', italic: true },
];
export const LENDER_CHECK = "The lender's closing instructions allow the buyer to e-sign the ALTA";
export const ADOPT_TEXT = 'I have read this document. I adopt the signature above as my electronic signature, with the same effect as signing on paper. Nobody else is signing for me.';

export const normName = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
export const maskEmail = (e) => { const s = String(e || ''); const at = s.indexOf('@'); return at < 2 ? s : `${s[0]}***${s.slice(at)}`; };
export const isPdf = (doc) => !!doc && (String(doc.mimeType || '').toLowerCase() === 'application/pdf' || /\.pdf$/i.test(String(doc.name || '')));
export const validImage = (img) => typeof img === 'string' && img.startsWith('data:image/png;base64,') && img.length >= 200 && img.length <= MAX_SIGNATURE_CHARS;
export const codeDigits = (c) => String(c || '').replace(/\D/g, '');

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
// SHA-256 of bytes (ArrayBuffer / Uint8Array) or of a string, as 64 hex characters
export async function sha256Hex(data) {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data instanceof Uint8Array ? data : new Uint8Array(data);
  return hex(await globalThis.crypto.subtle.digest('SHA-256', bytes));
}
// the bytes of what getDocumentContent returned: { blob } on the live site, { dataUrl } on demo data
export async function contentBytes(c) {
  if (!c) throw new Error('The document could not be read.');
  if (c.blob && typeof c.blob.arrayBuffer === 'function') return new Uint8Array(await c.blob.arrayBuffer());
  if (c.dataUrl) {
    const m = /^data:([^,]*?)(;base64)?,(.*)$/s.exec(c.dataUrl); if (!m) throw new Error('The document could not be read.');
    if (m[2]) { const bin = atob(m[3]); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
    return new TextEncoder().encode(decodeURIComponent(m[3]));
  }
  throw new Error('The document could not be read.');
}
export function bytesToDataUrl(bytes, mime = 'application/pdf') {
  let bin = ''; const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  return `data:${mime};base64,${btoa(bin)}`;
}
// a short fingerprint of the ALTA figures as sent: staff see "figures changed since this was sent" when today's statement differs
export async function altaFingerprint(st) {
  if (!st) return '';
  const rows = (st.sections || []).map((s) => [s.key, (s.rows || []).map((r) => [r.description, r.buyerDebit || 0, r.buyerCredit || 0, r.sellerDebit || 0, r.sellerCredit || 0])]);
  return (await sha256Hex(JSON.stringify({ v: st.view, rows, totals: st.totals || null, due: st.due || null }))).slice(0, 32);
}
// draw a typed name in a signature style; returns a PNG data URL (browser only)
export function typedSignatureImage(name, fontKey = 'script', doc = globalThis.document) {
  const f = SIGNATURE_FONTS.find((z) => z.key === fontKey) || SIGNATURE_FONTS[0];
  const c = doc.createElement('canvas'); c.width = 600; c.height = 160; const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#0b2a6b'; g.textBaseline = 'middle';
  let size = 64; const text = String(name || '').trim().slice(0, 80);
  do { g.font = `${f.italic ? 'italic ' : ''}${size}px ${f.css}`; size -= 4; } while (size > 20 && g.measureText(text).width > c.width - 40);
  g.fillText(text, 20, c.height / 2 + 4);
  return c.toDataURL('image/png');
}
// what the signing page needs to show for one step
export function signingSteps(v) {
  const mine = (v && v.mine) || {};
  return { consent: !!mine.consentAt, codeSent: !!mine.codeSentAt, freshLogin: !!mine.freshLogin, needsCode: !mine.freshLogin, signed: mine.status === 'signed', declined: mine.status === 'declined', canSign: !!(v && v.canSign) };
}
// how a signer was identified, for the certificate (fmt turns an ISO time into text): 'Signed in to the portal <time>' or 'Emailed code entered <time>'
export function identityText(s, fmt = (t) => t) {
  const m = s && (s.identityMethod || (s.codeVerifiedAt ? 'email_code' : null));
  if (m === 'portal_login') return `Signed in to the portal ${s.loginAt ? fmt(s.loginAt) : ''}`.trim();
  if (m === 'email_code') return `Emailed code entered ${s.codeVerifiedAt ? fmt(s.codeVerifiedAt) : ''}`.trim();
  return '';
}
