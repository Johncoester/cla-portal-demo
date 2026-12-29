/* JN-CRM-SIGNATURE-IMG and JN-CRM-TEMPLATE-IMG (Janine Santos, Dec 22 2026; tracker rows 715 and 716).
 * Uploaded images in CRM signatures, templates and composed emails go to storage; the HTML keeps the public address.
 * Fake data and a fake storage client. No network. Run: node test/test-crm-email-images.js */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const errOf = async (fn) => { try { await fn(); return ''; } catch (e) { return e.message; } };
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
window.getSelection = () => ({ rangeCount: 0, removeAllRanges() {}, addRange() {}, getRangeAt() { return null; } });
document.createRange = () => ({ selectNodeContents() {}, collapse() {}, cloneRange() { return this; }, toString() { return ''; } });
const inserted = [];
document.execCommand = (cmd, _, val) => { if (cmd === 'insertHTML') inserted.push(val); return true; };
globalThis.window = window; globalThis.document = document; globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
globalThis.sessionStorage = mem(); globalThis.localStorage = mem(); globalThis.Event = window.Event;
globalThis.location = { hash: '#/crm/signature', search: '' }; globalThis.confirm = () => true;

const img = await import('../js/data/crm-email-images.js');
const { sanitizeHtml, safeImageSrc, blockInner, cleanBlock } = await import('../js/data/crm-templates.js');
const { crmTemplatesSupabase } = await import('../js/data/supabase-crm-templates.js');
const { createMockAdapter } = await import('../js/data/mock-adapter.js');
const { signaturePage, templatesPage } = await import('../js/pages/crm-templates.js');
const { composeOverlay, closeCompose } = await import('../js/pages/crm-compose.js');
const { imageUploader, imageSrcFor } = await import('../js/pages/crm-rte.js');
const { toText } = await import('../js/ui.js');

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const bytesOf = (head, size = 64) => { const b = new Uint8Array(Math.max(size, head.length)); b.set(head); return b; };
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
const file = (head, type, size, name = 'logo.png') => new File([bytesOf(head, size)], name, { type });
const dataUrl = (size) => 'data:image/png;base64,' + Buffer.from(bytesOf(PNG, size)).toString('base64');
const MB = 1024 * 1024;

// ---------- limits match the migration ----------
const sql = readFileSync(new URL('../supabase/migrations/20261229150000_crm_email_images.sql', import.meta.url), 'utf8');
ok(img.EMAIL_IMAGE_MAX_BYTES === 2097152 && sql.includes("'crm-email-images', 'crm-email-images', true, 2097152"), 'the 2 MB limit matches the bucket');
ok(sql.includes("array['" + Object.keys(img.EMAIL_IMAGE_TYPES).join("', '") + "']"), 'the allowed types match the bucket');
ok(sql.includes('(' + Object.values(img.EMAIL_IMAGE_TYPES).join('|') + ')'), 'the file extensions match the policy');

// ---------- fake hosted client ----------
const UID = '55555555-5555-4555-8555-555555555555';
const HOST = 'https://example.supabase.co/storage/v1/object/public/';
const uploads = []; const saved = [];
let upErr = null; let hold = null; let host = HOST;
let who = { id: UID, role: 'Sales Person', isAdmin: false, email: 'sam@example.test', firstName: 'Sam', lastName: 'Demo' };
const from = (table) => { let row = null; const q = {
  select: () => q, eq: () => q, in: () => q, order: () => q,
  insert: (r) => { row = { id: 't1', ...r }; saved.push({ table, row }); return q; },
  update: (r) => { row = { id: 't1', ...r }; saved.push({ table, row }); return q; },
  upsert: (r) => { row = { ...r }; saved.push({ table, row }); return q; },
  maybeSingle: async () => ({ data: row, error: null }), single: async () => ({ data: row, error: null }),
  then: (a, b) => Promise.resolve({ data: [], error: null }).then(a, b) }; return q; };
const storage = { from: (bucket) => ({
  upload: async (path, body, opts) => { if (hold) await hold; if (upErr) return { data: null, error: upErr }; uploads.push({ bucket, path, body, opts }); return { data: { path }, error: null }; },
  getPublicUrl: (path) => ({ data: { publicUrl: host + bucket + '/' + path } }),
  createSignedUrl: () => { throw new Error('signed URLs must not be used'); } }) };
const pass = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };
const sb = { from, storage, supabaseUrl: 'https://example.supabase.co' };
const hosted = crmTemplatesSupabase({ sb, ok: pass, camel: (x) => x, me: async () => ({ ...who }), on() {}, one: async (q) => pass(await q.single()), self: { listCrmAssignees: async () => [] } });

const url = await hosted.uploadCrmEmailImage(file(PNG, 'image/png', 1.5 * MB, 'My Logo (final).PNG'));
const u0 = uploads[0];
ok(u0.bucket === 'crm-email-images' && new RegExp('^' + UID + '/[0-9a-f-]{36}\\.png$').test(u0.path), 'the path is <user id>/<random uuid>.<ext>');
ok(u0.opts.contentType === 'image/png' && u0.opts.upsert === false && u0.body.length === 1.5 * MB, 'the bytes go up with their type and never overwrite');
ok(url === HOST + 'crm-email-images/' + u0.path && safeImageSrc(url) === url, 'the public address comes back and the sanitizer keeps it');
ok(sanitizeHtml('<img src="' + url + '" alt="">').includes(url), 'the address survives in HTML');
ok(blockInner(cleanBlock({ type: 'image', src: url })).includes(url), 'the address renders in a builder block');
ok((await hosted.uploadCrmEmailImage(file(PNG, 'image/png'))) !== url, 'every upload gets a new name');
await hosted.uploadCrmEmailImage(file([0xff, 0xd8, 0xff, 0xe0], 'image/jpeg'));
await hosted.uploadCrmEmailImage(file(ascii('GIF89a'), 'image/gif'));
await hosted.uploadCrmEmailImage(file(ascii('RIFF0000WEBP'), ''));
ok(uploads.slice(-3).map((u) => u.path.split('.')[1] + ':' + u.opts.contentType).join() === 'jpg:image/jpeg,gif:image/gif,webp:image/webp', 'JPEG, GIF and WebP upload');
ok(!!(await hosted.uploadCrmEmailImage(file(PNG, 'image/png', 2 * MB))), 'exactly 2 MB is allowed');

let n = uploads.length;
let e = await errOf(() => hosted.uploadCrmEmailImage(file(PNG, 'image/png', 2 * MB + 1)));
ok(e.includes('2.1 MB') && e.includes('The limit is 2 MB'), 'an oversized image says the 2 MB limit');
ok((await errOf(() => hosted.uploadCrmEmailImage(file(ascii('<svg></svg>'), 'image/svg+xml')))) === img.WRONG_TYPE, 'SVG is refused');
ok((await errOf(() => hosted.uploadCrmEmailImage(file(ascii('%PDF-1.7'), 'application/pdf')))) === img.WRONG_TYPE, 'PDF is refused');
ok((await errOf(() => hosted.uploadCrmEmailImage(file(ascii('<svg></svg>'), 'image/png')))) === img.WRONG_TYPE, 'a renamed non-image is refused');
ok((await errOf(() => hosted.uploadCrmEmailImage(new File([], 'e.png', { type: 'image/png' })))).includes('empty'), 'an empty file is refused');
upErr = { message: 'Bucket not found', statusCode: '404' };
ok((await errOf(() => hosted.uploadCrmEmailImage(file(PNG, 'image/png')))) === img.UPLOAD_OFF, 'a missing bucket gives a plain message');
upErr = { message: 'new row violates row-level security policy', statusCode: '403' };
e = await errOf(() => hosted.uploadCrmEmailImage(file(PNG, 'image/png')));
ok(e.includes('not allowed') && !e.includes('row-level'), 'a refusal gives a plain message');
upErr = { message: 'internal weirdness 500' };
ok((await errOf(() => hosted.uploadCrmEmailImage(file(PNG, 'image/png')))) === img.UPLOAD_FAILED, 'other failures give a plain message');
upErr = null;
for (const [bad, why] of [['http://example.supabase.co/storage/v1/object/public/', 'plain http'], ['https://evil.example/storage/v1/object/public/', 'another host'], ['https://example.supabase.co.evil.example/storage/v1/object/public/', 'a look-alike host'], ['https://example.supabase.co/storage/v1/object/sign/', 'a non-public path']]) {
  host = bad; ok((await errOf(() => hosted.uploadCrmEmailImage(file(PNG, 'image/png')))) === img.UPLOAD_FAILED, 'an address on ' + why + ' is refused');
}
sb.supabaseUrl = 'http://example.supabase.co'; host = HOST.replace('https:', 'http:');
ok((await errOf(() => hosted.uploadCrmEmailImage(file(PNG, 'image/png')))) === img.UPLOAD_FAILED, 'a client that is not on https is refused');
sb.supabaseUrl = 'https://example.supabase.co'; host = HOST;
const real = who;
who = { ...real, role: 'Outside user' };
ok((await errOf(() => hosted.uploadCrmEmailImage(file(PNG, 'image/png')))).includes('staff only'), 'an outside user cannot upload');
who = { ...real, authId: '66666666-6666-4666-8666-666666666666', demoViewActive: true };
ok((await errOf(() => hosted.uploadCrmEmailImage(file(PNG, 'image/png')))).includes('read-only'), 'demo view cannot upload');
who = real;
ok(uploads.length === n, 'nothing refused reached storage');
who = { ...real, role: 'Processor' };
ok(!!(await hosted.uploadCrmEmailImage(file(PNG, 'image/png'))), 'a Processor can upload for their own signature');
who = real;

// ---------- saving ----------
const old = dataUrl(3000);
n = uploads.length;
ok((await hosted.saveCrmSignature('<img src="' + old + '">')).html.includes(old) && uploads.length === n, 'an earlier data: image that fits is kept as it is');
ok(sanitizeHtml('<img src="' + old + '">').includes(old) && blockInner(cleanBlock({ type: 'image', src: old })).includes(old), 'earlier data: images still render');
const pasted = dataUrl(100000);
const sig = await hosted.saveCrmSignature('<p>Sam</p><img src="' + pasted + '"><img src="' + pasted + '">');
ok(!sig.html.includes('data:') && sig.html.includes(HOST) && sig.html.length < 20000 && uploads.length === n + 1, 'an oversized pasted image in a signature moves to storage once');
ok((await errOf(() => hosted.saveCrmSignature('<p>' + 'x'.repeat(20001) + '</p>'))).includes('too long to save'), 'a signature that is too long gets a plain message');
await hosted.createCrmEmailTemplate({ module: 'lead', kind: 'builder', name: 'T', subject: 'S', blocks: [{ type: 'image', src: dataUrl(600000) }] });
ok(saved.at(-1).row.blocks[0].src.startsWith(HOST), 'an oversized embedded builder image moves to storage');
await hosted.updateCrmEmailTemplate('t1', { body: '<img src="' + dataUrl(600000) + '">' });
ok(saved.at(-1).row.body.includes(HOST), 'an oversized embedded image in a written template moves to storage');

// ---------- screens ----------
const api = createMockAdapter({ storage: mem(), sessionStorage: mem(), features: { crm: true } });
await api.signInDev('u-admin');
const me = await api.crmMe();
ok(imageUploader(api) === null, 'the offline demo has no uploader');
globalThis.FileReader = class { readAsDataURL() { this.result = old; Promise.resolve().then(() => this.onload()); } };
ok((await imageSrcFor(file(PNG, 'image/png'), null)) === old, 'the offline demo still shows an image');
api.uploadCrmEmailImage = (f) => hosted.uploadCrmEmailImage(f);

const mount = (view) => { document.body.innerHTML = ''; const root = document.createElement('div'); root.innerHTML = String(toText(view.body)); document.body.appendChild(root); view.mount(root); return root; };
const pick = (input, f) => { Object.defineProperty(input, 'files', { value: [f], configurable: true }); input.dispatchEvent(new window.Event('change')); };
function openDialog(root) {
  root.querySelector('[data-cmd="image"]').click();
  const f = document.querySelector('#img-form');
  const def = (k, v) => Object.defineProperty(f, k, { value: v, configurable: true });
  def('from', { value: 'upload' });
  for (const k of ['file', 'url', 'width', 'height', 'alt']) def(k, f.querySelector('[name="' + k + '"]'));
  return f;
}
const submit = async (f) => { f.dispatchEvent(new window.Event('submit', { cancelable: true })); await tick(); };

await api.saveCrmSignature('<p>Sam</p><img src="' + old + '">');
let root = mount(await signaturePage({ api, me, refresh() {} }));
ok(root.querySelector('[data-rte="sig"] img').getAttribute('src') === old, 'the signature editor shows an earlier data: image');
let f = openDialog(root);
ok(f.textContent.includes('up to 2 MB') && !f.textContent.includes('3 MB'), 'the dialog says up to 2 MB');
pick(f.file, file(PNG, 'image/png', 3 * MB));
ok(f.querySelector('[data-form-err]').textContent.includes('The limit is 2 MB'), 'the dialog warns as soon as a large file is chosen');
pick(f.file, file(ascii('%PDF'), 'application/pdf'));
await submit(f);
ok(f.querySelector('[data-form-err]').textContent === img.WRONG_TYPE && !inserted.length, 'the dialog refuses a wrong type');
pick(f.file, file(PNG, 'image/png', 500000));
let release; hold = new Promise((r) => { release = r; }); n = uploads.length;
await submit(f); await submit(f);
ok(f.querySelector('[data-img-ok]').textContent === 'Uploading...', 'the dialog shows that it is uploading');
release(); hold = null; await tick();
ok(uploads.length === n + 1 && inserted.length === 1 && inserted[0].includes(HOST) && !inserted[0].includes('data:'), 'one upload, and the editor inserts the public address');
f = openDialog(root); pick(f.file, file(PNG, 'image/png'));
hold = new Promise((r) => { release = r; });
await submit(f); document.getElementById('modal').remove(); release(); hold = null; await tick();
ok(inserted.length === 1, 'cancelling during an upload inserts nothing');

const made = await api.createCrmEmailTemplate({ module: 'lead', kind: 'builder', name: 'Flyer', subject: 'Hi', blocks: [{ type: 'image', src: old }], status: 'active' });
location.hash = '#/crm/templates/' + made.id;
root = mount(await templatesPage({ api, me, params: { id: made.id }, go() {}, refresh() {} }));
ok(root.querySelector('[data-canvas]').innerHTML.includes(old), 'the builder shows an earlier data: image');
root.querySelector('[data-block="0"] .tb-render').click();
const input = root.querySelector('[data-upload="src"]');
ok(root.querySelector('[data-upload-note]').textContent.includes('up to 2 MB'), 'the builder says up to 2 MB');
pick(input, file(PNG, 'image/png', 3 * MB)); await tick();
ok(root.querySelector('[data-upload-err]').textContent.includes('The limit is 2 MB'), 'the builder explains an oversized image');
pick(input, file(ascii('<svg>'), 'image/svg+xml')); await tick();
ok(root.querySelector('[data-upload-err]').textContent === img.WRONG_TYPE, 'the builder explains a wrong type');
hold = new Promise((r) => { release = r; });
pick(input, file(PNG, 'image/png', 1 * MB)); await tick();
root.querySelector('[data-save]').click(); await tick();
ok(document.getElementById('toasts').textContent.includes('still uploading'), 'Save waits for an upload in progress');
release(); hold = null; await tick();
ok(root.querySelector('[data-canvas]').innerHTML.includes(HOST) && !root.querySelector('[data-upload-err]').textContent, 'the builder shows the uploaded image');

document.body.innerHTML = '';
const [lead] = await api.listCrmLeads();
await composeOverlay(api, me, 'lead', lead.id);
f = openDialog(document.getElementById('compose-overlay')); pick(f.file, file(PNG, 'image/png')); await submit(f);
ok(inserted.length === 2 && inserted[1].includes(HOST), 'Send Email uses the same upload');
let sent = null; api.saveCrmEmail = async (v) => { sent = v; return { status: 'drafted' }; };
document.querySelector('[data-rte="compose"]').innerHTML = '<img src="' + dataUrl(300000) + '">';
document.querySelector('[data-send-now]').click(); await tick(50);
ok(sent && sent.html.includes(HOST) && !sent.html.includes('data:'), 'an oversized embedded image in Send Email moves to storage instead of being cut off');
closeCompose();

console.log(fail ? fail + ' failed' : 'crm email images passed');
process.exit(fail ? 1 : 0);
