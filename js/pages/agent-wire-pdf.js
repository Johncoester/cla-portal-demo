/* FF-120 (Francis, Dec 9 2026): the agent's wire instructions PDF. The profile block (My Agent Profile, under the typed bank fields) and the
 * line on a Commission information task. Nothing is downloaded on page load: View PDF asks for a 2-minute signed link when it is clicked. */
import { html, $, $$, toast, fmtDate } from '../ui.js?v=202611161500';
import { checkWirePdfFile, looksLikePdf, wirePdfSummary, WIRE_PDF_NOT_PDF_MSG, WIRE_PDF_OPEN_MSG, WIRE_PDF_TASK_LABEL } from '../data/wire-pdf.js?v=202612092000';

export function wirePdfBlockHtml() {
  return html`<div class="span2" data-wire-pdf-box>
    <h4>Wire instructions PDF (optional)</h4>
    <p class="muted small">You can also upload your bank's wire instructions as a PDF (up to 10 MB). It is kept with the details above, not instead of them. Only you can open it here. When you choose Wire on a Commission information task and answer Yes to "Send to the wire instructions previously provided?", a copy is attached to that task for CLA Title.</p>
    <p class="muted" data-wire-pdf-state>Loading…</p>
    <label class="fld">Upload a PDF<input type="file" accept="application/pdf,.pdf" data-wire-pdf-file aria-label="Upload your wire instructions PDF"></label>
    <p class="err-text" data-wire-pdf-err role="alert" hidden></p>
    <div><button type="button" class="ghost" data-wire-pdf-view hidden>View PDF</button> <button type="button" class="ghost" data-wire-pdf-remove hidden>Remove PDF</button></div>
  </div>`;
}

const readHead = async (file) => {
  try {
    const part = file.slice ? file.slice(0, 5) : null;
    if (part && part.arrayBuffer) return new Uint8Array(await part.arrayBuffer());
    if (file.arrayBuffer) return new Uint8Array((await file.arrayBuffer()).slice(0, 5));
  } catch (e) { /* unreadable: treated as not a PDF */ }
  return new Uint8Array(0);
};

/* Opens the PDF in a new tab. The tab is opened on the click (so a pop-up blocker allows it), then pointed at the signed link. */
export async function openWirePdf(api, path, onError) {
  const w = typeof window !== 'undefined' && window.open ? window.open('', '_blank') : null;
  try {
    const url = await api.readWirePdfUrl(path);
    if (w) { try { w.opener = null; } catch (e) { /* ignore */ } w.location.href = url; } else if (typeof location !== 'undefined') location.href = url;
  } catch (e) {
    if (w) { try { w.close(); } catch (er) { /* ignore */ } }
    (onError || ((m) => toast(m, 'err')))(WIRE_PDF_OPEN_MSG);
  }
}

export async function mountWirePdfBlock(root, { api }) {
  const box = $('[data-wire-pdf-box]', root);
  if (!box) return;
  if (!api.getMyWirePdf) { box.hidden = true; return; }
  const state = $('[data-wire-pdf-state]', box); const input = $('[data-wire-pdf-file]', box); const err = $('[data-wire-pdf-err]', box);
  const viewBtn = $('[data-wire-pdf-view]', box); const removeBtn = $('[data-wire-pdf-remove]', box);
  let cur = null; let busy = false;
  const showErr = (m) => { err.textContent = m || ''; err.hidden = !m; };
  const paint = (p) => {
    cur = p || null;
    state.textContent = cur ? `Saved: ${wirePdfSummary(cur)}${cur.uploadedAt ? `, uploaded ${fmtDate(cur.uploadedAt)}` : ''}. Upload another PDF to replace it.` : 'No PDF saved yet.';
    viewBtn.hidden = !(cur && cur.path); removeBtn.hidden = !(cur && cur.path);
    const label = input.closest('label'); if (label) label.hidden = !!(cur && cur.viewAs);
  };
  input.addEventListener('change', async () => {
    const file = input.files && input.files[0]; if (!file || busy) return;
    showErr(''); busy = true; input.disabled = true; const before = state.textContent; state.textContent = 'Uploading…';
    try {
      checkWirePdfFile(file);
      if (!looksLikePdf(await readHead(file))) throw new Error(WIRE_PDF_NOT_PDF_MSG);
      paint(await api.saveMyWirePdf(file)); toast(before.startsWith('Saved') ? 'Wire instructions PDF replaced' : 'Wire instructions PDF saved');
    } catch (e) { state.textContent = before; showErr(e.message); } finally { busy = false; input.disabled = false; input.value = ''; }
  });
  viewBtn.addEventListener('click', () => { showErr(''); if (cur && cur.path) openWirePdf(api, cur.path, showErr); });
  removeBtn.addEventListener('click', async () => {
    if (busy) return; showErr(''); busy = true;
    try { await api.clearMyWirePdf(); paint(null); toast('Wire instructions PDF removed'); } catch (e) { showErr(e.message); } finally { busy = false; }
  });
  try { paint(await api.getMyWirePdf()); } catch (e) { state.textContent = 'Your saved PDF could not be loaded. Refresh the page to try again.'; }
}

/* The line on a Commission information task. The agent who owns the task sees what will be (or was) attached; CLA staff see the attached PDF. */
export function taskWirePdfHtml(t) {
  const w = t && t.wirePdf; if (!w) return '';
  const onTask = w.task;
  if (t.wirePdfOwner) {
    if (!onTask) return '';
    return html`<p class="span2 muted small" data-task-wire-pdf="owner">${WIRE_PDF_TASK_LABEL} attached for CLA Title: <strong>${wirePdfSummary(onTask)}</strong>${onTask.path ? html` <button type="button" class="ghost" data-task-wire-pdf-view="${onTask.path}">View PDF</button>` : ''}</p>`;
  }
  if (!onTask) return '';
  return html`<div class="span2 note-box" data-task-wire-pdf="staff"><strong>${WIRE_PDF_TASK_LABEL}</strong><p class="small">The agent attached their saved wire instructions: ${wirePdfSummary(onTask)}${onTask.uploadedAt ? html`, ${fmtDate(onTask.uploadedAt)}` : ''}.
    ${onTask.path ? html`<button type="button" class="ghost" data-task-wire-pdf-view="${onTask.path}">View PDF</button>` : ''}</p></div>`;
}

export function bindTaskWirePdf(root, { api }) {
  $$('[data-task-wire-pdf-view]', root).forEach((b) => {
    if (b.dataset.bound === '1') return; b.dataset.bound = '1';
    b.addEventListener('click', () => openWirePdf(api, b.dataset.taskWirePdfView));
  });
}
