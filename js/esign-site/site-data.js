// CLA e-sign site (ESIGN-SITE-1, John Coester, Dec 15 2026): the rules the site's pages share. No screen code here, so tests can run it.
// The site is a stand-alone signing site (esign.clatitle.com) on the portal's own e-sign engine: invited users upload a PDF, place the
// Sign here boxes and email it to anyone for signature. Documents are kept per user; Admins see everyone's.

export const SITE_NAME = 'CLA e-sign';
export const MAX_PDF_BYTES = 50 * 1024 * 1024;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const INVITE_TOKEN_RE = /^[0-9a-f]{64}$/;
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// a file name the storage path and the documents table both accept: no slashes or control characters, ends in .pdf, at most 200 letters
export function cleanPdfName(name) {
  let n = String(name || '').replace(/[\\/\u0000-\u001f\u007f]/g, '-').replace(/\s+/g, ' ').trim();
  if (!/\.pdf$/i.test(n)) n = (n || 'Document') + '.pdf';
  if (n.length > 200) n = n.slice(0, 196).replace(/\s+$/, '') + '.pdf';
  return n;
}

// a site document lives in the uploader's own folder: esign/<user>/<new document id>/<file name>.pdf
export function sitePath(userId, docId, name) {
  if (!UUID_RE.test(String(userId || '')) || !UUID_RE.test(String(docId || ''))) throw new Error('The document could not be saved. Try the upload again.');
  return `esign/${userId}/${docId}/${cleanPdfName(name)}`;
}

// why a picked file cannot be sent ('' when it can)
export function pdfProblem(file) {
  if (!file) return 'Choose a PDF first.';
  const isPdf = String(file.type || '').toLowerCase() === 'application/pdf' || /\.pdf$/i.test(String(file.name || ''));
  if (!isPdf) return 'Only a PDF can be sent for signature. Save the document as a PDF first.';
  if (!file.size) return 'That file is empty.';
  if (file.size > MAX_PDF_BYTES) return 'The PDF must be smaller than 50 MB.';
  return '';
}

export const looksLikePdf = (bytes) => !!bytes && bytes.length > 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;   // %PDF

export const STATUS = {
  requested: ['Waiting for signatures', 'warn'],
  signed: ['Completed', 'good'],
  declined: ['Declined', 'bad'],
  cancelled: ['Cancelled', ''],
};
export const statusOf = (r) => STATUS[r && r.status] || [String((r && r.status) || ''), ''];
export const SIGNER_STATUS = { requested: 'Waiting', signed: 'Signed', declined: 'Declined' };

// what a signer row says: "Signed Dec 15, 3:02 PM", "Waiting (signs 2nd)", "Declined: <reason>"
export function signerLine(s, fmt = (x) => String(x || '')) {
  if (!s) return '';
  if (s.status === 'signed') return `Signed ${fmt(s.signedAt)}`;
  if (s.status === 'declined') return `Declined${s.declineReason ? ': ' + s.declineReason : ''}`;
  return s.signOrder ? `Waiting (signs #${s.signOrder})` : 'Waiting';
}

export const canCancel = (r) => !!r && (r.status === 'requested' || r.status === 'declined');

// the requests of one document, newest first; documents with no request yet are "not sent"
export function documentRows(overview) {
  const docs = (overview && overview.documents) || []; const reqs = (overview && overview.requests) || [];
  const completed = new Set(reqs.map((r) => r.signedDocumentId).filter(Boolean));
  return docs.filter((d) => !completed.has(d.id)).map((d) => ({ ...d, requests: reqs.filter((r) => r.docId === d.id) }));
}

// the invite form: email required; a first name for someone new (the database says when the email already has a portal login)
export function inviteProblem({ email, firstName } = {}, { needName = true } = {}) {
  const e = String(email || '').trim();
  if (!EMAIL_RE.test(e)) return 'Enter a valid email address.';
  if (needName && !String(firstName || '').trim()) return 'Enter the person\'s first name.';
  return '';
}

// the new-password form (invite and reset)
export function passwordProblem(pw, again) {
  if (String(pw || '').length < 8) return 'Use at least 8 characters.';
  if (String(pw).length > 72) return 'Use at most 72 characters.';
  if (again !== undefined && pw !== again) return 'The two passwords do not match.';
  return '';
}

// #/..., parsed
export function parseRoute(hash) {
  const h = String(hash || '').replace(/^#\/?/, '');
  const [path] = h.split('?'); const seg = path.split('/').filter(Boolean);
  if (seg[0] === 'invite' && INVITE_TOKEN_RE.test(seg[1] || '')) return { page: 'invite', token: seg[1] };
  if (seg[0] === 'invite') return { page: 'invite', token: '' };
  if (seg[0] === 'login') return { page: 'login' };
  if (seg[0] === 'all') return { page: 'all' };
  if (seg[0] === 'users') return { page: 'users' };
  return { page: 'mine' };
}

export async function sha256Hex(bytes) {
  const d = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function bytesToDataUrl(bytes, mime = 'application/pdf') {
  let s = ''; const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) s += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  return `data:${mime};base64,${btoa(s)}`;
}

export const newId = () => (globalThis.crypto && globalThis.crypto.randomUUID ? globalThis.crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16)));

// the placed boxes (esign-prepare.js) in the shape the database takes
export const boxesFrom = (fields) => (Array.isArray(fields) ? fields : []).map((f) => ({ signer: f.signerId, kind: f.kind, page: f.page, x: f.x, y: f.y, w: f.w, h: f.h,
  required: f.required !== false, label: f.label || '' }));
