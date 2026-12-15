/* MF-164 (Matt Landsberg, email Dec 14 2026 3:58 PM ET, confirmed 5:10 PM ET, Gmail 1a2769b722dc05be): on MD-26-97677 a listing agent attached a
 * file to a portal message and the admin could not see it in Documents. On TEST the document row was there, but the stored file was the 15
 * characters "[object Object]": a portal message hands each attachment over as { name, size, mimeType, dataUrl } AND as file: <that object>,
 * and uploadBytes took the plain object as the body. Four more TEST files (since Nov 9) have the same 15-byte body.
 * Fake storage client. Fake data, no hosted project, no secrets, no SQL.
 * Run: node test/test-mf-164-message-attachment-bytes.js */
import { readFileSync } from 'node:fs';
import { uploadBytes, EMPTY_UPLOAD } from '../js/data/upload-bytes.js';
import { nov5Supabase } from '../js/data/supabase-nov5.js';
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const PDF = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4 fake contract').toString('base64');
const JPG = 'data:image/jpeg;base64,' + Buffer.from('fake-jpeg-bytes').toString('base64');

// 1) The exact object sendMessage hands to addDocument (supabase-adapter.js): the compose item, also passed as file.
const item = { name: 'IMG_2975.jpeg', size: 15, mimeType: 'image/jpeg', dataUrl: JPG };
const asSent = { name: item.name, description: '', mimeType: item.mimeType, size: item.size, dataUrl: item.dataUrl || null, file: item, visibility: 'all', docType: '', wireInstructions: false };
const body = await uploadBytes(asSent);
ok(body && typeof body.text === 'function', 'a message attachment uploads a Blob, not the plain object');
ok(body && (await body.text()) === 'fake-jpeg-bytes', 'the stored bytes are the file the agent picked');
ok(body && (await body.text()) !== '[object Object]', 'never the 15 characters "[object Object]"');
// the nested data URL is used when only file: carries it
const nested = await uploadBytes({ name: 'a.pdf', file: { name: 'a.pdf', dataUrl: PDF } });
ok(nested && (await nested.text()) === '%PDF-1.4 fake contract', 'a data URL inside file: is read when the outer one is missing');
// a real File / Blob still wins (Documents page, ID upload, CRM note files)
const real = new Blob(['real bytes'], { type: 'application/pdf' });
ok(await uploadBytes({ file: real, dataUrl: PDF }) === real, 'a real selected file is still the body as it is');
ok(await uploadBytes({ body: new Uint8Array([1, 2, 3]) }) instanceof Uint8Array, 'typed-array bodies still pass through');
// an empty file is refused with a plain message (the agent's phone handed over 0 bytes)
let empty = ''; try { await uploadBytes({ name: 'IMG_1.jpeg', file: new Blob([]) }); } catch (e) { empty = e.message; }
ok(empty === EMPTY_UPLOAD, 'an empty file is refused, with what to do next');
let emptyUrl = ''; try { await uploadBytes({ name: 'IMG_1.jpeg', dataUrl: 'data:application/octet-stream;base64,' }); } catch (e) { emptyUrl = e.message; }
ok(emptyUrl === EMPTY_UPLOAD, 'an empty data URL is refused too');
ok(!/error|code|null|undefined/i.test(EMPTY_UPLOAD), 'the message has no technical words');

// 2) Hosted addDocument with the message shape: what reaches storage is the file.
const uploads = []; const inserted = [];
const chain = (table) => { const o = {}; let row = null;
  ['select', 'eq', 'order', 'in'].forEach((m) => { o[m] = () => o; });
  o.insert = (r) => { inserted.push(r); row = r; return Promise.resolve({ data: null, error: null }); };
  o.single = () => Promise.resolve({ data: inserted[inserted.length - 1] || null, error: null });
  return o; };
const sb = { auth: { getUser: async () => ({ data: { user: { id: 'agent-1' } }, error: null }) }, from: chain, storage: { from: () => ({ upload: async (path, b, opts) => { uploads.push({ path, b, opts }); return { data: { path }, error: null }; } }) }, rpc: async () => ({ data: null, error: null }) };
const okf = (r) => { if (r && r.error) throw new Error(r.error.message); return r ? r.data : null; };
const camel = (x) => x;
const api = nov5Supabase({ sb, ok: okf, camel, me: async () => ({ id: 'agent-1', role: 'Outside user' }), confirmedId: () => 'agent-1' });
await api.addDocument('deal-1', asSent);
const up = uploads[0];
ok(up && up.b && typeof up.b.text === 'function' && (await up.b.text()) === 'fake-jpeg-bytes', 'hosted: the bucket gets the picked file');
ok(up && up.opts && up.opts.contentType === 'image/jpeg', 'hosted: stored with its image type');
ok(inserted[0] && inserted[0].size_bytes === 15 && inserted[0].mime_type === 'image/jpeg', 'hosted: the document row keeps the size and type');
uploads.length = 0; inserted.length = 0;
let refused = ''; try { await api.addDocument('deal-1', { name: 'IMG_2.jpeg', size: 0, mimeType: '', dataUrl: 'data:application/octet-stream;base64,', file: { name: 'IMG_2.jpeg', size: 0, mimeType: '', dataUrl: 'data:application/octet-stream;base64,' } }); } catch (e) { refused = e.message; }
ok(refused === EMPTY_UPLOAD && uploads.length === 0 && inserted.length === 0, 'hosted: an empty file stores nothing and makes no document row');

// 3) sendMessage still sends every attachment through addDocument with its data URL
const src = readFileSync(new URL('../js/data/supabase-adapter.js', import.meta.url), 'utf8');
ok(/a\.addDocument\(dealId, \{ name: file\.name,[^\n]*dataUrl: file\.dataUrl \|\| null, file,/.test(src), 'sendMessage passes the data URL with each attachment');
console.log(fail ? fail + ' FAILED' : 'all ok');
process.exit(fail ? 1 : 0);
