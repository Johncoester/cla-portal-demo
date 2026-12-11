/* ESIGN-DONE (John Coester, Dec 10 2026: "it must work just like DocuSign"; part 3 of 3): when every signer has signed, the completed PDF
 * (signatures, initials, dates and text drawn into their boxes, a Certificate of Completion page at the end) is saved on the order, shown on
 * the last signer's done screen, listed as Completed, and emailed to every signer and the sender from testportal@clatitle.com with a link
 * that opens it with no sign-in and no code. Checks the PDF maker, the edge function's done / donepdf actions and the completion step, the
 * demo data flow for every role that signs, the screens and the wiring. Database rules: test/test-esign-done-sql.sh. Fake orders only. */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { inflateSync, deflateSync } from 'node:zlib';
import * as PDFLib from '../js/data/vendor/pdf-lib/pdf-lib.esm.min.js';
import { completedPdf, etTime, plain } from '../js/data/esign-done-pdf.js';
import { handleRoom, checkBody, makeComplete, ACTIONS } from '../supabase/functions/esign-room/logic.mjs';
import { OWN_SENDER_TEMPLATES, senderIdFor } from '../supabase/functions/_shared/outbox-core.mjs';
import { newRoomToken } from '../js/data/esign-room.js';
import { listPanel, roomMessage } from '../js/pages/esign-room.js';
import { signedBody } from '../js/pages/esign-signed.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { bytesToDataUrl } from '../js/data/esign.js';
import { createPdf } from '../js/data/pdf-mini.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const refused = async (p, re, m) => { try { await p; ok(false, m + ' (no error)'); } catch (e) { ok(re.test(e.message), m + (re.test(e.message) ? '' : ` (got: ${e.message})`)); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const hex = (s) => Buffer.from(s, 'latin1').toString('hex').toUpperCase();
// the text drawn on the pages (pdf-lib compresses page contents and writes text as hex)
const pageText = (doc) => { let all = ''; doc.context.enumerateIndirectObjects().forEach(([, o]) => { if (o && o.contents && o.dict) { try { all += Buffer.from(inflateSync(Buffer.from(o.contents))).toString('latin1'); } catch { all += Buffer.from(o.contents).toString('latin1'); } } }); return all.toUpperCase(); };
let TEXT = '';
const has = (text) => TEXT.includes(hex(text)) || TEXT.includes(text.toUpperCase());
// a real PNG (a signature picture), 60 x 20 pixels, big enough to pass the signing checks
const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return ~c >>> 0; };
const chunk = (type, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(type), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const PNG = (() => { const w = 60; const h = 20; const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = (x * 7 + y * 13) % 256; raw[o + 1] = (x * 3) % 256; raw[o + 2] = 120; }
  return 'data:image/png;base64,' + Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64'); })();

// 1. the PDF maker
ok(read('js/data/esign-done-pdf.js') === read('supabase/functions/esign-room/esign-done-pdf.js'), 'the edge function runs an exact copy of the PDF maker');
ok(!/^import /m.test(read('js/data/esign-done-pdf.js')), 'the PDF maker imports nothing (pdf-lib is passed in)');
ok(/npm:pdf-lib@1\.17\.1/.test(read('supabase/functions/esign-room/index.ts')) && JSON.parse(read('js/data/vendor/pdf-lib/VENDOR.json')).version === '1.17.1', 'the edge function and the demo use the same pdf-lib version');
ok(etTime('2026-12-11T03:05:09Z') === 'Dec 10, 2026, 10:05:09 PM ET', 'times are Eastern, labelled ET');
ok(plain('Ann “A” — Ō…') === 'Ann "A" - ?...', 'odd characters are made safe for the PDF fonts');
const orig = (() => { const p = createPdf({ title: 'Addendum' }); p.page(); p.text(72, 720, 'Page one', { size: 12 }); p.page(); p.text(72, 720, 'Page two', { size: 12 }); return p.bytes(); })();
const data = { requestId: 'r1', envelopeId: 'ENV-77', docName: 'Addendum.pdf', fileNumber: 'MD-26-1', property: '1 Main St', requestedByName: 'Pat Processor', requestedByEmail: 'pat@example.test',
  requestedAt: '2026-12-10T22:00:00Z', completedAt: '2026-12-11T03:00:00Z', docSha256: 'b'.repeat(64), consentTitle: 'Consent to Electronic Records and Signatures', consentVersion: 1, consentText: 'SAMPLE consent text.',
  signers: [{ name: 'Bea Buyer', email: 'bea@example.test', role: 'Client-Buyer', sentAt: '2026-12-10T22:00:00Z', viewedAt: '2026-12-10T22:01:00Z', signedAt: '2026-12-10T22:02:00Z', ip: '198.51.100.7',
    signedVia: 'email link', typedName: 'Bea Buyer', method: 'drawn', consentAt: '2026-12-10T22:02:00Z', signatureImage: PNG, initialsImage: PNG,
    values: { s: 'signature', d: '12/10/2026', t: 'Blue house', i: 'initial' },
    fields: [{ id: 's', kind: 'signature', page: 2, x: 0.1, y: 0.7, w: 0.3, h: 0.05 }, { id: 'd', kind: 'date', page: 0, x: 0.6, y: 0.7, w: 0.2, h: 0.03 },
      { id: 't', kind: 'text', page: 1, x: 0.1, y: 0.2, w: 0.3, h: 0.03 }, { id: 'i', kind: 'initial', page: 1, x: 0.8, y: 0.9, w: 0.1, h: 0.04 }, { id: 'x', kind: 'text', page: 9, x: 0.1, y: 0.1, w: 0.1, h: 0.1 }] },
  { name: 'Lia Agent', email: 'lia@example.test', role: 'Listing Agent', sentAt: '2026-12-10T22:00:00Z', viewedAt: null, signedAt: '2026-12-11T03:00:00Z', ip: null, signedVia: 'portal sign-in',
    typedName: 'Lia Agent', method: 'typed', consentAt: '2026-12-11T03:00:00Z', signatureImage: PNG, values: { a: 'signature' }, fields: [{ id: 'a', kind: 'signature', page: 1, x: 0.5, y: 0.5, w: 0.3, h: 0.05 }] }] };
const out = await completedPdf(PDFLib, orig, data);
const back = await PDFLib.PDFDocument.load(out); TEXT = pageText(back);
ok(back.getPageCount() === 3, 'the completed PDF is the original 2 pages plus the Certificate of Completion');
ok(back.getTitle() === 'Addendum.pdf - Completed', 'its title says Completed');
for (const t of ['Certificate of Completion', 'ENV-77', 'Addendum.pdf', 'Bea Buyer', 'bea@example.test', 'Client-Buyer', 'Listing Agent', '198.51.100.7', 'not captured', 'Blue house', '12/10/2026',
  'Dec 10, 2026, 5:02:00 PM ET', 'Consent to Electronic Records and Signatures', 'SAMPLE consent text.', 'portal sign-in']) ok(has(t), `the PDF includes "${t}"`);
const imgs = (() => { let n = 0; back.context.enumerateIndirectObjects().forEach(([, o]) => { if (o && o.dict && String(o.dict.get(PDFLib.PDFName.of('Subtype'))) === '/Image') n += 1; }); return n; })();
ok(imgs >= 1, 'the signature pictures are drawn in');
ok((await PDFLib.PDFDocument.load(await completedPdf(PDFLib, orig, { ...data, signers: [] }))).getPageCount() === 3, 'no signer data still makes a certificate page');

// 2. the edge function
const t = newRoomToken(); const R1 = '11111111-1111-4111-8111-111111111111';
ok(ACTIONS.has('done') && ACTIONS.has('donepdf'), 'two new actions: done (the Completed email link) and donepdf (from a signing link)');
ok(checkBody({ action: 'done', token: t }).token === t && checkBody({ action: 'done', token: 'short' }) === null, 'done needs a well-formed link');
ok(checkBody({ action: 'donepdf', token: t, requestId: R1 }).requestId === R1 && checkBody({ action: 'donepdf', token: t }).requestId === null && checkBody({ action: 'donepdf', token: t, requestId: 'x' }) === null, 'donepdf takes an optional request id, checked first');
const calls = []; let completeMode = 'ok';
const deps = { sha256: async (s) => createHash('sha256').update(s).digest('hex'), gate: async () => true,
  open: async () => ({ status: 'signed', completePending: true }), doc: async () => null, signedUrl: async (p, s) => `https://files/${p}?s=${s}`,
  finish: async () => ({ ok: true, allSigned: true, status: 'signed' }), decline: async () => ({}), hop: async () => ({}),
  complete: async (tok) => { calls.push(['complete', tok]); if (completeMode === 'fail') throw new Error('storage down'); return { name: 'Addendum - Completed.pdf', path: 'deal/doc/completed.pdf' }; },
  doneOpen: async (tok) => (tok === t ? { status: 'ready', docName: 'Addendum - Completed.pdf', path: 'deal/doc/completed.pdf', fileNumber: 'MD-1' } : { status: 'invalid' }),
  doneDoc: async (tok, id) => { calls.push(['doneDoc', id]); return { name: 'Addendum - Completed.pdf', path: 'deal/doc/completed.pdf' }; } };
const req = (body) => new Request('https://fn/esign-room', { method: 'POST', headers: { origin: 'https://testportal.clatitle.com', 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.4' }, body: JSON.stringify(body) });
const call = async (b) => { const r = await handleRoom(req(b), deps); return { status: r.status, body: await r.json() }; };
let r = await call({ action: 'finish', token: t, payload: { consent: true } });
ok(r.status === 200 && r.body.result.completed && r.body.result.completed.url === 'https://files/deal/doc/completed.pdf?s=60' && calls[0][1] === t, 'the last signer\'s Finish makes the completed PDF and returns a 60-second link to it');
completeMode = 'fail'; r = await call({ action: 'finish', token: t, payload: { consent: true } });
ok(r.status === 200 && r.body.result.allSigned === true && r.body.result.completePending === true && !r.body.result.completed, 'if making it fails, the signature still counts and it is tried again later');
completeMode = 'ok'; r = await call({ action: 'open', token: t });
ok(r.body.view.completed && r.body.view.completed.name === 'Addendum - Completed.pdf' && r.body.view.completePending === false, 'opening a signed link makes a missing completed copy');
deps.finish = async () => ({ ok: true, allSigned: false }); const before = calls.length; r = await call({ action: 'finish', token: t, payload: { consent: true } });
ok(calls.length === before && !r.body.result.completed, 'not the last signer: nothing is made');
r = await call({ action: 'done', token: t });
ok(r.status === 200 && r.body.url === 'https://files/deal/doc/completed.pdf?s=60' && r.body.view.docName === 'Addendum - Completed.pdf' && !('path' in r.body.view), 'the Completed email link opens the PDF (the storage path is not sent to the browser)');
r = await call({ action: 'done', token: newRoomToken() });
ok(r.status === 200 && r.body.view.status === 'invalid' && !r.body.url, 'a wrong Completed link gets no file');
r = await call({ action: 'donepdf', token: t, requestId: R1 });
ok(r.status === 200 && r.body.url && calls.at(-1)[1] === R1, 'from a signing link: the completed PDF of one of their own requests');

// the completion step: once, and nothing left behind
const store = new Map(); const removed = []; let saved = 0;
const mk = (done = null) => makeComplete({
  rpc: async (fn, a) => { if (fn === 'service_esign_done_data') return { dealId: '22222222-2222-4222-8222-222222222222', docPath: 'orig.pdf', doneDocumentId: done, donePath: done ? 'x/y/completed.pdf' : null, doneName: 'A - Completed.pdf', signers: [] };
    saved += 1; return saved === 1 ? { created: true, name: 'A - Completed.pdf', path: a.p_path } : { created: false, name: 'A - Completed.pdf', path: 'first/path' }; },
  download: async () => orig, upload: async (p, b) => store.set(p, b), remove: async (p) => removed.push(p),
  build: (o, d) => completedPdf(PDFLib, o, d), sha256Bytes: async (b) => createHash('sha256').update(b).digest('hex'), uuid: () => '33333333-3333-4333-8333-333333333333' });
const c1 = await mk()(t);
ok(c1.path === '22222222-2222-4222-8222-222222222222/33333333-3333-4333-8333-333333333333/completed.pdf' && store.size === 1, 'the completed PDF goes to <order>/<new document>/completed.pdf');
const c2 = await mk()(t);
ok(c2.path === 'first/path' && removed.length === 1, 'a second finish at the same moment keeps the first copy and removes its own upload');
const c3 = await mk('44444444-4444-4444-8444-444444444444')(t);
ok(c3.path === 'x/y/completed.pdf' && store.size === 1, 'already made: nothing is made again');

// 3. the Completed email goes from the portal mailbox
ok(OWN_SENDER_TEMPLATES.includes('esign_completed') && senderIdFor({ template_key: 'esign_completed', sender_profile_id: 'box' }, { processor_id: 'p' }) === 'box', 'the outbox sends Completed emails from the portal mailbox (testportal@)');

// 4. demo data: every role that signs, then the completed PDF
const pdf = orig;
const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-proc');
const doc = await api.addDocument('deal-1', { name: 'Addendum (FAKE).pdf', mimeType: 'application/pdf', size: pdf.length, dataUrl: bytesToDataUrl(pdf), visibility: 'all' });
const cands = await api.listSignatureCandidates(doc.id);
const roles = Object.fromEntries(cands.filter((p) => p.canSee && p.hasEmail).map((p) => [p.roleLabel, p.profileId]));
const want = ['Client-Buyer', 'Client-Seller', 'Buyer Agent', 'Listing Agent'].filter((x) => roles[x]);
ok(want.length === 4, 'the demo file has a signer for every role that signs');
const ids = want.map((x) => roles[x]);
const fields = ids.flatMap((id, i) => [{ signerId: id, kind: 'signature', page: 2, x: 0.08, y: 0.5 + i * 0.1 }, { signerId: id, kind: 'date', page: 2, x: 0.6, y: 0.51 + i * 0.1 }]);
fields.push({ signerId: ids[0], kind: 'text', page: 1, x: 0.1, y: 0.2, label: 'Buyer phone' }, { signerId: ids[0], kind: 'initial', page: 1, x: 0.8, y: 0.9 });
const rq = await api.requestSignature(doc.id, { signerIds: ids, docSha256: 'a'.repeat(64), fields });
const other = await api.requestSignature((await api.addDocument('deal-1', { name: 'Other (FAKE).pdf', mimeType: 'application/pdf', size: pdf.length, dataUrl: bytesToDataUrl(pdf), visibility: 'all' })).id, { signerIds: [ids[0]], docSha256: 'a'.repeat(64) });
const box = await api.listOutbox();
const tokenFor = (pid, reqDoc) => { const o = box.find((z) => (z.templateKey === 'esign_request') && z.toProfileId === pid && z.body.includes(reqDoc)); const m = o && /#\/sign\/([A-Za-z0-9_-]{43})/.exec(o.body); return m && m[1]; };
let last = null;
for (const [i, id] of ids.entries()) {
  const tok = tokenFor(id, 'Addendum'); const v = await api.openSigningRoom(tok);
  const values = Object.fromEntries(v.fields.map((f) => [f.id, f.kind === 'date' ? '12/10/2026' : f.kind === 'text' ? '301-555-0100' : f.kind]));
  const res = await api.finishSigningRoom(tok, { consent: true, typedName: `Signer ${i}`, initials: 'S', method: 'drawn', signatureImage: PNG, initialsImage: PNG, values });
  if (i < ids.length - 1) ok(!res.completed, `${want[i]} signs: not completed yet`);
  else { last = res; ok(res.allSigned && res.completed && /^data:application\/pdf;base64,/.test(res.completed.dataUrl) && res.completed.name === 'Addendum (FAKE) - Completed.pdf', `${want[i]} signs last: the completed PDF comes back for the done screen`); }
}
const lastPdf = await PDFLib.PDFDocument.load(Buffer.from(last.completed.dataUrl.split(',')[1], 'base64'));
ok(lastPdf.getPageCount() === 4, 'the demo completed PDF has the 2 pages plus the certificate (2 pages for 4 signers)');
const docs = await api.listDocuments('deal-1');
const done = docs.find((d) => d.name === 'Addendum (FAKE) - Completed.pdf');
ok(done && done.docType === 'Completed' && done.visibility === 'all', 'staff Documents shows the completed PDF, type Completed, with the original\'s visibility');
const sigs = await api.listSignatureRequests('deal-1');
const mineReq = sigs.find((z) => z.id === rq.id);
ok(mineReq && mineReq.signedDocumentId === done.id && mineReq.signedDocumentName === done.name, 'the staff Signatures list points at the completed copy');
const mails = (await api.listOutbox()).filter((o) => o.templateKey === 'esign_completed');
ok(mails.length === 5, 'Completed emails: the 4 signers and the staff sender');
ok(mails.every((o) => o.fromEmail === 'testportal@clatitle.com' && o.subject === 'Completed: Addendum (FAKE).pdf for ' + (o.subject.split(' for ')[1] || '') && /#\/signed\/[A-Za-z0-9_-]{43}/.test(o.body) && !/base64/.test(o.body)), 'from testportal@, "Completed: <document> for <file#>", a link and never the file');
ok(new Set(mails.map((o) => /#\/signed\/([A-Za-z0-9_-]{43})/.exec(o.body)[1])).size === 5, 'each person has their own link');
const dtok = /#\/signed\/([A-Za-z0-9_-]{43})/.exec(mails.find((o) => o.toProfileId === ids[1]).body)[1];
await api.signOut();
const opened = await api.openCompletedDocument(dtok);
ok(opened.view.status === 'ready' && opened.view.docName === done.name && /^data:application\/pdf/.test(opened.dataUrl), 'signed out, the Completed link opens the completed PDF (no sign-in, no code)');
ok((await api.openCompletedDocument(newRoomToken())).view.status === 'invalid', 'a made-up Completed link opens nothing');
const sellerTok = tokenFor(ids[0], 'Addendum');
const again = await api.openSigningRoom(sellerTok);
ok(again.status === 'signed' && again.completed && again.completed.name === done.name, 'the signing link afterwards says the completed copy is ready');
const otherTok = tokenFor(ids[0], 'Other');
const ov = await api.openSigningRoom(otherTok);
const item = ov.myRequests.find((z) => z.requestId === rq.id);
ok(item && item.status === 'completed', 'the left list on another document shows this one as Completed');
const got = await api.completedSigningPdf(otherTok, rq.id);
ok(got.name === done.name && /^data:application\/pdf/.test(got.dataUrl), 'a Completed item opens the completed PDF');
await refused(api.completedSigningPdf(otherTok, other.id), /not one of yours/, 'a request they have not signed has no completed PDF to open');

// 5. screens
const lp = String(listPanel({ myRequests: [{ requestId: R1, docName: 'A.pdf', status: 'completed', current: false }, { requestId: 'b', docName: 'B.pdf', status: 'needs', current: true }] }));
ok(lp.includes(`data-esr-done="${R1}"`) && lp.includes('Completed &middot; view'), 'the list shows Completed, and a click opens it');
ok(String(listPanel({ myRequests: [{ requestId: R1, docName: 'A.pdf', status: 'completed' }, { requestId: 'b', docName: 'B.pdf', status: 'completed', current: true }] })).includes('All completed'), 'everything completed: the list says so');
const sm = String(roomMessage({ status: 'signed', requestId: R1, docName: 'A.pdf', completed: { name: 'A - Completed.pdf' } }));
ok(sm.includes(`data-esr-done="${R1}"`) && sm.includes('View the completed document'), 'an already-signed link offers the completed document');
ok(!String(roomMessage({ status: 'signed', docName: 'A.pdf' })).includes('data-esr-done'), 'not completed yet: no button');
const sb1 = String(signedBody({ status: 'ready', docName: 'A - Completed.pdf', fileNumber: 'MD-1', property: '1 Main', completedAt: '2026-12-11T03:00:00Z' }));
ok(sb1.includes('data-esr-doneview') && sb1.includes('Certificate of Completion') && sb1.includes('A - Completed.pdf'), 'the Completed link page shows the PDF straight away');
ok(String(signedBody({ status: 'expired' })).includes('has expired') && String(signedBody({ status: 'invalid' })).includes('not valid') && String(signedBody(null)).includes('not valid'), 'bad and expired links say so in plain words');
const page = read('js/pages/esign-room.js');
ok(/const completed = r && r\.allSigned && r\.completed/.test(page) && /viewPdf\(el, completed, completed\.name\)/.test(page), 'the last signer\'s done screen shows the completed PDF');
ok(/URL\.createObjectURL\(new Blob\(\[data\], \{ type: 'application\/pdf' \}\)\)/.test(page) && /Download the completed PDF/.test(page), 'a Download button that keeps working after the 60-second link runs out');

// 6. wiring
const app = read('js/app.js');
ok(/const PUBLIC = new Set\([^)]*'signed'/.test(app) && /seg\[0\] === 'signed'/.test(app) && /'signed': \(\) => loadRoute\(\(\) => import\('\.\/pages\/esign-signed\.js\?v=\d+'\)\)/.test(app), '#/signed/<token> opens without a portal sign-in');
ok(/if \(p === 'signed'\) return true;/.test(read('js/data/locked-links.js')), 'the route guard lets the Completed link through');
const live = read('js/data/supabase-esign.js');
ok(/action: 'done', token/.test(live) && /action: 'donepdf', token/.test(live), 'the live site calls the edge function for both');
const link = read('js/pages/esign-link.js');
ok(/openCompletedFrom\(root, api, token, b\.getAttribute\('data-esr-done'\)\)/.test(link) && /removeEventListener\('click', onDone\)/.test(link), 'a Completed click opens it; the handler is removed when the page closes');
const idx = read('supabase/functions/esign-room/index.ts');
ok(/service_esign_done_open/.test(idx) && /service_esign_room_done_doc/.test(idx) && /upsert: false/.test(idx) && /\$\{d\.dealId\}\/\$\{id\}\/completed\.pdf|completed\.pdf/.test(read('supabase/functions/esign-room/logic.mjs')), 'the edge function saves a new file (never overwrites) and uses the service-role functions');
const sql = read('supabase/migrations/20261211040000_esign_done.sql');
ok(/perform private\.assert_esign_service\(\)/.test(sql) && /for update/.test(sql) && /'esign_completed', 'esign_completed'/.test(sql) && /testportal@clatitle\.com/.test(sql), 'database: edge-function only, once per request, Completed emails from the portal mailbox');
ok(read('supabase/rollbacks/20261211040000_esign_done.sql').includes('drop table if exists private.esign_done_links'), 'rollback included');
ok(/Completed copy/.test(read('js/pages/esign-ui.js')), 'the staff Signatures list says Completed');
ok(/ESIGN-DONE/.test(read('css/esign-room.css')), 'the completed-PDF styles are in the signing stylesheet');

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('esign done passed');
