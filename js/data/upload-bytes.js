/* The bytes a document upload will store. The form sends a data URL. Hosted storage also accepts a File.
 * Missing bytes is a failure. This does not talk to a hosted bucket. */
const UPLOAD_EXT = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'txt', 'png', 'jpg', 'jpeg', 'heic', 'heif', 'webp'];
const MIME_EXT = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif', 'application/pdf': 'pdf' };

// A phone camera often hands back "image" with no extension. The document rule rejects that name.
export function uploadFileName(name, mime) {
  let base = String(name || 'upload').replace(/[\\/]/g, '_').replace(/^\.+/, '').slice(0, 180) || 'upload';
  const dot = base.lastIndexOf('.');
  const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
  if (UPLOAD_EXT.includes(ext)) return base.slice(0, 200);
  const type = String(mime || '').toLowerCase();
  const add = MIME_EXT[type] || (type.startsWith('image/') ? 'jpg' : 'pdf');
  return `${base}.${add}`.slice(0, 200);
}

// MF-164 (Matt, Dec 14 2026): only real bytes count as the upload body: a File / Blob, an ArrayBuffer or typed array, or text.
// A portal message hands each attachment over as { name, size, mimeType, dataUrl } and also as file: <that same object>. That plain
// object was taken as the body, so storage kept the 15 characters "[object Object]" instead of the file: the document was listed but
// could not be opened (a listing agent's photo on MD-26-97677). Now a plain object is skipped and its data URL is read instead.
const isBytes = (x) => !!x && (typeof x === 'string' || (typeof Blob !== 'undefined' && x instanceof Blob) || x instanceof ArrayBuffer || ArrayBuffer.isView(x)
  || (typeof x === 'object' && typeof x.arrayBuffer === 'function' && typeof x.size === 'number'));
export const EMPTY_UPLOAD = 'This file is empty, so it was not attached. If it is stored in the cloud (iCloud, Google Drive), save it to your phone or computer first, then choose it again.';
const sizeOf = (x) => (typeof x === 'string' ? x.length : x && typeof x.size === 'number' ? x.size : x && typeof x.byteLength === 'number' ? x.byteLength : -1);
export async function uploadBytes(file) {
  const direct = file ? [file.body, file.file, file.data].find(isBytes) : null;
  const nested = file && file.file && !isBytes(file.file) && file.file.dataUrl ? file.file.dataUrl : '';
  let out = direct;
  if (!out && file && (file.dataUrl || nested)) {
    let res;
    try { res = await fetch(file.dataUrl || nested); }
    catch (e) { throw new Error('The selected file could not be read. Choose it again.'); }
    if (!res.ok) throw new Error('The selected file could not be read. Choose it again.');
    out = await res.blob();
  }
  if (!out) throw new Error('Choose a file to upload.');
  if (sizeOf(out) === 0) throw new Error(EMPTY_UPLOAD);
  return out;
}
