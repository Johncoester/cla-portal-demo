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

/* MF-149 (Matt Landsberg, Dec 14 2026: "allow for .png files to be uploaded to documents"; Matt: "all parties").
 * A Mac screenshot is a .png named like "Screenshot 2026-12-14 at 2.15.18 PM.png" where macOS puts a narrow no-break space
 * (U+202F) before AM/PM. Hosted storage refuses a key with that character (or other non-ASCII / unusual characters) with
 * 400 Invalid key, so the upload failed for every role (TEST edge log Dec 14 2:16 PM ET: four POST 400s on that name).
 * The storage key now uses a safe copy of the name. The name people see (documents.name) is unchanged. */
const STORAGE_KEY_OK = /[A-Za-z0-9 _.!*'()&$@=;:+,-]/;
export function storageKeyName(name) {
  const raw = String(name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[\u00a0\u2000-\u200a\u202f\u205f\u3000]/g, ' ');
  let out = '';
  for (const ch of raw) out += STORAGE_KEY_OK.test(ch) ? ch : '_';
  out = out.replace(/_+/g, '_').replace(/ {2,}/g, ' ').replace(/^[ .]+/, '').trim();
  const dot = out.lastIndexOf('.');
  const base = dot >= 0 ? out.slice(0, dot) : out;
  if (!base.replace(/[_ ]/g, '')) out = 'file' + (dot >= 0 ? out.slice(dot) : '');   // nothing readable left: file.png
  return out.slice(0, 200);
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
