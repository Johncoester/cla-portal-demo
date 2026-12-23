// MF-173 (Matt, Dec 22 2026, tracker row 703): drag and drop a file to upload it, for every role that can already upload.
// One shared helper for Documents, task uploads, email attachments and message attachments.
// A dropped file is put into the same <input type="file"> the chooser uses and the input's own "change" is fired, so it goes
// through exactly the same checks, lists and permissions as a file picked with the chooser. Nothing here uploads or checks on its own.

const DROP_CLASS = 'file-drop';
const OVER_CLASS = 'over';

// Every armed drop area clears its highlight when a drop lands anywhere or the drag ends, so no highlight is left behind.
// Areas no longer on the page are forgotten, so re-drawn forms do not pile up.
const endWatchers = new Map();
let endWatched = null;
function watchDragEnd(doc) {
  if (endWatched === doc) return;
  endWatched = doc;
  const all = () => { for (const [area, fn] of endWatchers) { if (!area.isConnected) endWatchers.delete(area); else fn(); } };
  doc.addEventListener('drop', all);
  doc.addEventListener('dragend', all);
}

const hasFiles = (e) => { const t = e.dataTransfer; if (!t) return false; try { return [...(t.types || [])].includes('Files'); } catch { return false; } };

// Dropping a file anywhere outside a drop area must not make the browser open the file (which leaves the page and loses typed work).
let guarded = null;
export function guardPageFromFileDrops(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || guarded === doc) return;
  guarded = doc;
  const stop = (e) => {
    if (!hasFiles(e)) return;
    if (e.defaultPrevented) return;   // another drop area already accepted this drag; leave its dropEffect alone
    const t = e.target;
    // A file dropped straight onto an enabled <input type="file"> is taken by the browser itself (works on main). Dropping on its
    // <label> is not taken natively (checked in Chrome), so labels outside our drop areas keep the protection.
    const native = t && t.closest ? t.closest('input[type="file"]') : null;
    if (native && native === t && !native.disabled) return;
    e.preventDefault();
    if (e.type === 'dragover' && e.dataTransfer && !t.closest?.(`.${DROP_CLASS}, [data-drop]`)) { try { e.dataTransfer.dropEffect = 'none'; } catch { /* read-only in some browsers */ } }
  };
  doc.addEventListener('dragover', stop);
  doc.addEventListener('drop', stop);
}

// Put dropped files into the input, the way the chooser does, then fire its change.
export function putFilesIntoInput(input, files) {
  let list = [...(files || [])];
  if (!list.length) return 0;
  if (!(input.multiple || input.hasAttribute('multiple'))) list = list.slice(0, 1);   // a one-file box keeps one file, as the chooser allows
  const dt = new DataTransfer();
  list.forEach((f) => dt.items.add(f));
  input.files = dt.files;
  input.dispatchEvent(new input.ownerDocument.defaultView.Event('change', { bubbles: true }));
  return list.length;
}

/** Make a file input accept dropped files.
 *  zone: the element that shows the drop area (default: the input's own <label>, else its parent).
 *  onFiles: optional; when given, dropped files go there instead of into the input (for a box that already handles drops itself). */
export function enableFileDrop(input, { zone = null, hint = true, onFiles = null } = {}) {
  if (!input || input.dataset.fileDrop === '1') return null;
  const area = zone || input.closest('label') || input.parentElement;
  if (!area) return null;
  input.dataset.fileDrop = '1';
  guardPageFromFileDrops(input.ownerDocument);
  area.classList.add(DROP_CLASS);
  if (hint && !area.querySelector('.file-drop-hint')) {
    const h = input.ownerDocument.createElement('span');
    h.className = 'file-drop-hint muted small';
    h.textContent = ' or drag and drop here';
    input.insertAdjacentElement('afterend', h);
  }
  let depth = 0;
  const clear = () => { depth = 0; area.classList.remove(OVER_CLASS); };
  const usable = () => !input.disabled && !input.readOnly;
  area.addEventListener('dragenter', (e) => { if (!hasFiles(e) || !usable()) return; e.preventDefault(); depth += 1; area.classList.add(OVER_CLASS); });
  area.addEventListener('dragover', (e) => { if (!hasFiles(e) || !usable()) return; e.preventDefault(); try { e.dataTransfer.dropEffect = 'copy'; } catch { /* ignore */ } area.classList.add(OVER_CLASS); });
  area.addEventListener('dragleave', (e) => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth || !e.relatedTarget) clear(); });   // relatedTarget is empty when the drag leaves the window or is cancelled
  endWatchers.set(area, clear); watchDragEnd(area.ownerDocument);
  area.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault(); depth = 0; area.classList.remove(OVER_CLASS);
    if (!usable()) return;
    const files = e.dataTransfer ? e.dataTransfer.files : null;
    if (!files || !files.length) return;
    if (onFiles) onFiles(files); else putFilesIntoInput(input, files);
  });
  return area;
}

/** Arm every file input matching selector inside root. */
export function enableFileDropAll(root, selector = 'input[type="file"]', opts = {}) {
  return [...(root || document).querySelectorAll(selector)].map((i) => enableFileDrop(i, opts)).filter(Boolean);
}
