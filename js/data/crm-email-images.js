/* crm-email-images.js : images inside CRM signatures, email templates and composed emails (JN-CRM-SIGNATURE-IMG, JN-CRM-TEMPLATE-IMG).
 * An uploaded image goes to the public-read crm-email-images bucket and the HTML keeps only its address.
 * The limits here match supabase/migrations/20261229150000_crm_email_images.sql and the existing database checks. */
export const EMAIL_IMAGE_BUCKET = 'crm-email-images';
export const EMAIL_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const EMAIL_IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
export const EMAIL_IMAGE_ACCEPT = Object.keys(EMAIL_IMAGE_TYPES).join(',');
export const EMAIL_IMAGE_HINT = 'PNG, JPG, GIF, WEBP; up to 2 MB';
// crm_user_signatures_html_check, crm_email_templates_body_check / _blocks_check, crm_emails body_html check
export const SIGNATURE_LIMIT = 20000, TEMPLATE_LIMIT = 600000, COMPOSE_LIMIT = 200000;

export const WRONG_TYPE = 'That file is not a supported image. Choose a PNG, JPG, GIF or WEBP image.';
export const UPLOAD_OFF = 'Image uploads are not available yet. Use a web address for the image, or try again later.';
export const UPLOAD_FAILED = 'The image could not be uploaded. Check your connection and try again.';
export function tooLarge(size) {
  const mb = Math.max(2.1, Math.ceil((Number(size) / (1024 * 1024)) * 10) / 10).toFixed(1).replace(/\.0$/, '');
  return `That image is ${size ? mb + ' MB' : 'too large'}. The limit is 2 MB. Choose a smaller image.`;
}
const declared = (file) => { const t = String((file && file.type) || '').toLowerCase(); return t === 'image/jpg' ? 'image/jpeg' : t; };

// Quick check before any upload. A file with no stated type is judged by its bytes in readEmailImage.
export function checkEmailImage(file) {
  if (!file) throw new Error('Choose an image file.');
  const t = declared(file);
  if (t && !EMAIL_IMAGE_TYPES[t]) throw new Error(WRONG_TYPE);
  if (!(file.size > 0)) throw new Error('That image file is empty. Choose another image.');
  if (file.size > EMAIL_IMAGE_MAX_BYTES) throw new Error(tooLarge(file.size));
}
export function sniffImage(b) {
  const at = (i, s) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b[0] === 0x89 && at(1, 'PNG\r\n\x1a\n')) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (at(0, 'GIF87a') || at(0, 'GIF89a')) return 'image/gif';
  if (at(0, 'RIFF') && at(8, 'WEBP')) return 'image/webp';
  return '';
}
// The stored type comes from the file's own bytes, so a renamed file of another kind is refused.
export async function readEmailImage(file) {
  checkEmailImage(file);
  let bytes; try { bytes = new Uint8Array(await file.arrayBuffer()); } catch (e) { throw new Error('That image could not be read. Choose it again.'); }
  if (bytes.length > EMAIL_IMAGE_MAX_BYTES) throw new Error(tooLarge(bytes.length));
  const type = sniffImage(bytes); if (!type) throw new Error(WRONG_TYPE);
  return { bytes, type, ext: EMAIL_IMAGE_TYPES[type] };
}
export function uploadErrorMessage(err, size) {
  const msg = String((err && (err.message || err.error)) || ''); const code = String((err && (err.statusCode || err.status)) || '');
  if (/bucket not found/i.test(msg)) return UPLOAD_OFF;
  if (code === '413' || /maximum allowed size|too large/i.test(msg)) return tooLarge(size > EMAIL_IMAGE_MAX_BYTES ? size : 0);
  if (code === '415' || /mime type/i.test(msg)) return WRONG_TYPE;
  if (/row-level security|unauthorized/i.test(msg)) return 'Your login is not allowed to upload images here. Ask an Admin if you think it should be.';
  return UPLOAD_FAILED;
}

// ---------- images that were pasted or dropped in as data: URLs ----------
const DATA_IMG = /data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/=]+/gi;
function dataUrlBlob(url) {
  const i = url.indexOf(','); const type = url.slice(5, url.indexOf(';')).toLowerCase();
  let bin; try { bin = atob(url.slice(i + 1)); } catch (e) { throw new Error('An image in this content could not be read. Remove it and add it again with the Image button.'); }
  const bytes = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
  return new Blob([bytes], { type });
}
// char_length counts characters; jsonb::text adds a space after each ':' and ','.
const chars = (s) => s.length - (s.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g) || []).length;
export const htmlLength = (h) => chars(String(h || ''));
export function blocksLength(list, slack = true) { const s = JSON.stringify(list || []); return chars(s) + (slack ? (s.match(/[,:]/g) || []).length : 0); }

// Content that fits is returned untouched, so images saved earlier as data: URLs stay as they are.
// Content over the limit has its embedded images moved to storage. If it is still too long, a plain message.
async function fit(value, measure, limit, upload, what, least = measure) {
  if (measure(value) <= limit) return value;
  const found = new Map();
  const walk = (v, fn) => (typeof v === 'string' ? fn(v) : Array.isArray(v) ? v.map((x) => walk(x, fn)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, fn)])) : v);
  walk(value, (s) => { for (const m of s.match(DATA_IMG) || []) if (m.length > 400) found.set(m, ''); return s; });
  const blobs = [...found.keys()].map((m) => [m, dataUrlBlob(m)]);
  blobs.forEach(([, b]) => checkEmailImage(b));
  for (const [m, b] of blobs) found.set(m, await upload(b));
  const next = walk(value, (s) => s.replace(DATA_IMG, (m) => found.get(m) || m));
  if (least(next) > limit) throw new Error(`This ${what} is too long to save. Shorten it or remove some formatting, then try again.`);
  return next;
}
export const fitHtml = (h, limit, upload, what) => fit(String(h || ''), htmlLength, limit, upload, what);
export const fitBlocks = (list, upload) => fit(list || [], (l) => blocksLength(l), TEMPLATE_LIMIT, upload, 'template', (l) => blocksLength(l, false));
