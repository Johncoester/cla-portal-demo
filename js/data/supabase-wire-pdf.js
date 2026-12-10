/* [SUPABASE] FF-120: the agent's wire instructions PDF (database file 20261209200000_ff120_agent_wire_pdf.sql). Same names / shapes as
 * mock-part-wire-pdf.js. The private 'agent-wire-pdfs' bucket has no public URL: a file opens through a 2-minute signed URL, made only when
 * the person clicks View PDF. The storage policies decide who may upload, open or delete; the functions keep the records. */
import { WIRE_PDF_BUCKET, WIRE_PDF_MAX_BYTES, WIRE_PDF_SIGNED_SECONDS, WIRE_PDF_SIZE_MSG, WIRE_PDF_OPEN_MSG, checkWirePdfFile, wirePdfPath } from './wire-pdf.js?v=202612092000';
import { isPayloadTooLargeError } from './upload-limit.js?v=202611312900';

const UPLOAD_FAILED = 'The PDF could not be uploaded. Check your connection and try again. Nothing was changed.';
const COPY_FAILED = 'Your saved wire instructions PDF could not be attached. Open My Agent Profile, upload the PDF again, then save this task.';
const meta = (r) => (r ? { path: r.path || '', fileName: r.fileName || 'Wire instructions.pdf', sizeBytes: Number(r.sizeBytes) || 0,
  uploadedAt: r.uploadedAt || r.attachedAt || null, ...(r.sourcePath ? { sourcePath: r.sourcePath } : {}), ...(r.viewAs ? { viewAs: true } : {}) } : null);

export function wirePdfSupabase({ sb, ok, me }) {
  const bucket = () => sb.storage.from(WIRE_PDF_BUCKET);
  const uploadPdf = async (path, body) => {
    const up = await bucket().upload(path, body, { contentType: 'application/pdf', upsert: false });
    if (up && up.error) throw new Error(isPayloadTooLargeError(up.error) ? WIRE_PDF_SIZE_MSG : UPLOAD_FAILED);
  };
  const removeQuietly = async (path) => { if (!path) return; try { await bucket().remove([path]); } catch (e) { /* an old file left behind is unreadable to others; the record already moved on */ } };
  return {
    async getMyWirePdf() { return meta(ok(await sb.rpc('get_my_wire_pdf'))); },
    // file: a File (or Blob with name / size / type). Checked here, uploaded to <me>/profile/<uuid>.pdf, then recorded; the old file is deleted.
    async saveMyWirePdf(file) {
      const u = await me(); if (!u) throw new Error('Please sign in.');
      const c = checkWirePdfFile(file);
      if (c.size > WIRE_PDF_MAX_BYTES) throw new Error(WIRE_PDF_SIZE_MSG);
      const path = wirePdfPath(u.id, 'profile');
      await uploadPdf(path, file);
      let r;
      try { r = ok(await sb.rpc('save_my_wire_pdf', { p_path: path, p_name: c.name })); } catch (e) { await removeQuietly(path); throw e; }
      if (r && r.previousPath) await removeQuietly(r.previousPath);
      return this.getMyWirePdf();
    },
    async clearMyWirePdf() { const prev = ok(await sb.rpc('clear_my_wire_pdf')); await removeQuietly(prev); },
    // A 2-minute link for View PDF (profile copy or task copy). Made on click only, never on page load.
    async readWirePdfUrl(path) {
      if (!path) throw new Error(WIRE_PDF_OPEN_MSG);
      const r = await bucket().createSignedUrl(path, WIRE_PDF_SIGNED_SECONDS);
      if (!r || r.error || !r.data || !r.data.signedUrl) throw new Error(WIRE_PDF_OPEN_MSG);
      return r.data.signedUrl;
    },
    // One small read for a Commission task: the PDF attached to it, and (for the agent who owns it) their saved profile PDF.
    async getTaskWirePdf(taskId) { const r = ok(await sb.rpc('get_task_wire_pdf', { p_task: taskId })); return r ? { task: meta(r.task), mine: meta(r.mine) } : null; },
    // action from wirePdfTaskAction: 'attach' copies the saved PDF to <me>/tasks/<task>/<uuid>.pdf and records it; 'detach' takes it off the task.
    async syncTaskWirePdf(taskId, action, mine) {
      if (action === 'detach') { ok(await sb.rpc('detach_my_wire_pdf_from_task', { p_task: taskId })); return null; }
      if (action !== 'attach' || !mine || !mine.path) return undefined;
      const u = await me(); if (!u) throw new Error('Please sign in.');
      const dl = await bucket().download(mine.path);
      if (!dl || dl.error || !dl.data) throw new Error(COPY_FAILED);
      const path = wirePdfPath(u.id, 'task', taskId);
      await uploadPdf(path, dl.data);
      return meta(ok(await sb.rpc('attach_my_wire_pdf_to_task', { p_task: taskId, p_path: path })));
    },
  };
}
