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

export async function uploadBytes(file) {
  if (file && (file.body || file.file || file.data)) return file.body || file.file || file.data;
  if (file && file.dataUrl) {
    let res;
    try { res = await fetch(file.dataUrl); }
    catch (e) { throw new Error('The selected file could not be read. Choose it again.'); }
    if (!res.ok) throw new Error('The selected file could not be read. Choose it again.');
    return await res.blob();
  }
  throw new Error('Choose a file to upload.');
}
