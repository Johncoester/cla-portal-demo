/* FF-120 (Francis, Dec 9 2026 5:59 PM ET; confirmed 6:28 PM ET). An agent uploads their commission wire instructions as a PDF on
 * My Agent Profile, next to the typed bank fields (MF-130). When they choose Wire on the Commission information task and answer Yes to
 * "Send to the wire instructions previously provided?", a copy of the PDF is attached to that task for CLA Title.
 * Only the agent sees their profile PDF. CLA staff on the file see the copy attached to the task. Clients never see either.
 * Files live in the private 'agent-wire-pdfs' bucket and open through short-lived signed URLs (database file 20261209200000_ff120_agent_wire_pdf.sql). */
export const WIRE_PDF_BUCKET = 'agent-wire-pdfs';
export const WIRE_PDF_MAX_BYTES = 10 * 1024 * 1024;   // the bucket's own limit (10 MB)
export const WIRE_PDF_SIGNED_SECONDS = 120;
export const WIRE_PDF_TYPE_MSG = 'Choose a PDF file. Only PDF wire instructions can be saved here.';
export const WIRE_PDF_SIZE_MSG = 'This PDF is larger than 10 MB. Save a smaller PDF (for example, print it to PDF again) and try again.';
export const WIRE_PDF_EMPTY_MSG = 'This file is empty. Choose your wire instructions PDF again.';
export const WIRE_PDF_NOT_PDF_MSG = 'This file is not a real PDF. Open your wire instructions, save or print them as a PDF, and try again.';
export const WIRE_PDF_OPEN_MSG = 'The PDF could not be opened. Refresh the page and try again.';
export const WIRE_PDF_TASK_LABEL = 'Wire instructions PDF';

/* A chosen file's name, type and size, checked before anything is uploaded. Throws one plain sentence. */
export function checkWirePdfFile(file) {
  const f = file || {};
  const name = String(f.name || '');
  const type = String(f.type || f.mimeType || '').toLowerCase();
  const pdfName = /\.pdf$/i.test(name);
  if (!pdfName || (type && type !== 'application/pdf')) throw new Error(WIRE_PDF_TYPE_MSG);
  const size = Number(f.size) || 0;
  if (size <= 0) throw new Error(WIRE_PDF_EMPTY_MSG);
  if (size > WIRE_PDF_MAX_BYTES) throw new Error(WIRE_PDF_SIZE_MSG);
  return { name: cleanWirePdfName(name), size, type: 'application/pdf' };
}

/* The first bytes of a real PDF are "%PDF-". A renamed picture or document is refused before upload. */
export function looksLikePdf(bytes) {
  const b = bytes || [];
  return b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d;
}

export function cleanWirePdfName(name) {
  const n = String(name || '').replace(/[\u0000-\u001f/\\]/g, '').trim().slice(0, 200);
  return n || 'Wire instructions.pdf';
}

/* "First Bank wire.pdf (1.2 MB)" */
export function wirePdfSize(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} bytes`;
}
export const wirePdfSummary = (p) => (p ? `${p.fileName}${p.sizeBytes ? ` (${wirePdfSize(p.sizeBytes)})` : ''}` : '');

/* A random file name inside the agent's own folder (the database only accepts <uuid>.pdf). */
export function wirePdfPath(uid, kind, taskId = '') {
  const id = (globalThis.crypto && crypto.randomUUID) ? crypto.randomUUID() : null;
  if (!id) throw new Error('This browser cannot upload files. Try another browser.');
  return kind === 'task' ? `${uid}/tasks/${taskId}/${id}.pdf` : `${uid}/profile/${id}.pdf`;
}

/* What saving the Commission task does with the PDF:
 *  'attach' when Wire + "Yes, use the wire instructions previously provided" + a saved PDF that is not already the one on the task,
 *  'detach' when the task has a PDF but the agent now chose No or another payout method,
 *  'none' otherwise (a PDF already on the task stays when the agent later removes or replaces the one on their profile). */
export function wirePdfTaskAction({ payout, choice, mine, onTask }) {
  const wantPdf = payout === 'Wire' && choice === 'yes' && !!(mine && mine.path);
  if (wantPdf) return onTask && onTask.sourcePath === mine.path ? 'none' : 'attach';
  return onTask && (payout !== 'Wire' || choice === 'no') ? 'detach' : 'none';
}
