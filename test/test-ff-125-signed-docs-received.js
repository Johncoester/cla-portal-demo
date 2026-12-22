/* FF-125 follow-up (Francis Santos, Dec 22 2026 12:39 PM ET, Gmail 1a29ed6b71d40274; tracker row 656):
 * "the 'Save to folder' option is only available under Sent Items. Could we please make this option available under the Received
 * section instead of Sent Items?" The completed signed copy is saved as uploaded by the staff member who asked for the signature, so
 * that person saw it under Sent. Now a request's signed / completed copy is Received for everyone, Sent no longer lists it, and
 * All files keeps it with "Save to folder". The Signatures list shows "Save to folder" everywhere except the Sent tab.
 * Mock mode and a hosted-style paged adapter (fake). No network. Fake data only. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { deflateSync } from 'node:zlib';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { bytesToDataUrl } from '../js/data/esign.js';
import { createPdf } from '../js/data/pdf-mini.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node; globalThis.Event = window.Event;
window.HTMLElement.prototype.scrollIntoView = () => {}; window.HTMLElement.prototype.focus = () => {};
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const store = mem();
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return ~c >>> 0; };
const chunk = (type, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(type), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const PNG = (() => { const w = 60; const h = 20; const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = (x * 7 + y * 13) % 256; raw[o + 1] = (x * 3) % 256; raw[o + 2] = 120; }
  return 'data:image/png;base64,' + Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64'); })();
const orig = (() => { const p = createPdf({ title: 'Addendum' }); p.page(); p.text(72, 720, 'Page one', { size: 12 }); return p.bytes(); })();

const api = createMockAdapter({ storage: store, sessionStorage: mem() });
const { render } = await import('../js/pages/dealdocs.js');

// send a PDF for signature as the given staff member and have the buyer sign it: returns { docId, reqId, signedId }
async function completeAs(staffId, name) {
  await api.signInDev(staffId);
  const doc = await api.addDocument('deal-1', { name, mimeType: 'application/pdf', size: orig.length, dataUrl: bytesToDataUrl(orig), visibility: 'all', docType: 'Contract / addendum' });
  const cands = await api.listSignatureCandidates(doc.id);
  const buyer = cands.find((p) => p.roleLabel === 'Client-Buyer' && p.canSee && p.hasEmail);
  const rq = await api.requestSignature(doc.id, { signerIds: [buyer.profileId], docSha256: 'a'.repeat(64),
    fields: [{ signerId: buyer.profileId, kind: 'signature', page: 1, x: 0.1, y: 0.5 }] });
  const box = await api.listOutbox();
  const o = box.filter((z) => z.templateKey === 'esign_request' && z.toProfileId === buyer.profileId && z.body.includes(name.replace(/\.pdf$/, ''))).pop()
    || box.filter((z) => z.templateKey === 'esign_request' && z.toProfileId === buyer.profileId).pop();
  const m = o && /#\/sign\/([A-Za-z0-9_-]{43})/.exec(o.body); const tok = m && m[1];
  await api.openSigningRoom(tok);
  const v = await api.openSigningRoom(tok);
  const values = Object.fromEntries((v.fields || []).map((f) => [f.id, f.kind]));
  await api.finishSigningRoom(tok, { consent: true, typedName: 'Buyer', initials: 'B', method: 'drawn', signatureImage: PNG, initialsImage: PNG, values });
  await api.signInDev(staffId);
  const sig = (await api.listSignatureRequests('deal-1')).find((r) => r.id === rq.id);
  return { docId: doc.id, reqId: rq.id, signedId: sig && sig.signedDocumentId, tok };
}

const A = await completeAs('u-proc', 'Addendum One (FAKE).pdf');
ok(!!A.signedId, 'the Processor sent an addendum and the completed copy was made');
await api.signInDev('u-proc');
const allDocs = await api.listDocuments('deal-1');
ok(allDocs.find((d) => d.id === A.signedId).uploadedBy === 'u-proc', 'the completed copy is saved as uploaded by the Processor who asked (unchanged)');

async function paint(userId, t = 'all', extra = '', useApi = api, dealId = 'deal-1') {
  if (useApi === api) await api.signInDev(userId);
  const session = useApi === api ? await api.getSession() : { id: userId, role: 'Processor', isAdmin: false };
  const deal = useApi === api ? await api.getDeal(dealId) : { id: dealId, participants: [] };
  globalThis.location = { hash: '#/deals/' + dealId + '/documents?t=' + t + extra }; window.location = globalThis.location;
  const view = await render({ api: useApi, user: session, deal, refresh() {} });
  document.body.innerHTML = '';
  const root = document.body.appendChild(document.createElement('div'));
  root.innerHTML = String(view.body);
  view.mount(root);
  await wait(60);
  return root;
}
const ids = (root) => [...root.querySelectorAll('tr[data-doc-item]')].map((r) => r.getAttribute('data-doc-item'));
const rowBtn = (root, id, req) => root.querySelector('tr[data-doc-item="' + id + '"] [data-signed-folder="' + req + '"]');
const sigBtn = (root, req) => root.querySelector('#sigtable [data-sigfolder="' + req + '"]');

// ---- Francis's case: the Processor who asked for the signature
{
  const rec = await paint('u-proc', 'received');
  ok(ids(rec).includes(A.signedId), 'Processor, Received: the completed signed copy is listed');
  ok(!!rowBtn(rec, A.signedId, A.reqId), 'Processor, Received: the completed copy has "Save to folder"');
  ok(!!sigBtn(rec, A.reqId), 'Processor, Received: the Signatures list has "Save to folder"');
  const sent = await paint('u-proc', 'sent');
  ok(!ids(sent).includes(A.signedId), 'Processor, Sent: the completed signed copy is not listed');
  ok(ids(sent).includes(A.docId), 'Processor, Sent: the original document sent for signature is still listed');
  ok(!sent.querySelector('[data-signed-folder], [data-sigfolder]'), 'Processor, Sent: no "Save to folder" anywhere (rows or Signatures list)');
  ok(!!sent.querySelector('#sigtable [data-sigreq="' + A.reqId + '"]'), 'Processor, Sent: the Signatures list itself is still shown');
  const all = await paint('u-proc', 'all');
  ok(ids(all).includes(A.signedId) && !!rowBtn(all, A.signedId, A.reqId), 'Processor, All files: the completed copy is listed with "Save to folder"');
  ok(!!sigBtn(all, A.reqId), 'Processor, All files: the Signatures list keeps "Save to folder"');
  // counts: Received + Sent = All files
  const nAll = ids(all).length; const nRec = ids(rec).length; const nSent = ids(sent).length;
  ok(nRec + nSent === nAll, 'Processor: Received (' + nRec + ') + Sent (' + nSent + ') = All files (' + nAll + ')');
}

// ---- the move itself from Received
{
  const rec = await paint('u-proc', 'received');
  const folders = (await api.listDealFolders('deal-1')).filter((f) => !f.virtual);
  const target = folders.find((f) => /^Closing$/.test(f.name)) || folders[0];
  const rb = rowBtn(rec, A.signedId, A.reqId);
  if (rb) rb.click(); else ok(false, 'Processor, Received: no "Save to folder" on the completed copy to move it');
  await wait(20);
  const form = document.querySelector('[data-sig-folder-form]');
  ok(!!form, 'Processor, Received: "Save to folder" opens the folder popup');
  const pick = form ? form.querySelector('[data-sig-folder-pick]') : null;
  if (pick) {
  [...pick.options].forEach((o) => { if (o.value === target.id) o.setAttribute('selected', ''); else o.removeAttribute('selected'); });
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await wait(60);
  }
  await api.signInDev('u-proc');
  ok((await api.listDocuments('deal-1')).find((d) => d.id === A.signedId).folderId === target.id, 'Processor, Received: the completed copy moved into ' + target.name);
  const again = await paint('u-proc', 'received');
  const row = again.querySelector('tr[data-doc-item="' + A.signedId + '"]');
  ok(row && row.textContent.includes(target.name), 'Processor, Received: after the move the copy still shows under Received, in its new folder');
  const sent = await paint('u-proc', 'sent');
  ok(!ids(sent).includes(A.signedId), 'Processor, Sent: after the move the copy is still not under Sent');
}

// ---- manual "Save signed copy": a request signed in the portal (no automatic completed PDF), then the Processor saves the
// signature certificate, which is linked as the request's signed copy (esign_attach_signed). It is uploaded by the Processor.
let M = null;
try {
  await api.signInDev('u-proc');
  const doc = await api.addDocument('deal-1', { name: 'Portal Signed Addendum (FAKE).pdf', mimeType: 'application/pdf', size: orig.length, dataUrl: bytesToDataUrl(orig), visibility: 'all', docType: 'Contract / addendum' });
  const cands = await api.listSignatureCandidates(doc.id);
  const buyer = cands.find((p) => p.roleLabel === 'Client-Buyer' && p.canSee && p.hasEmail);
  const rq = await api.requestSignature(doc.id, { signerIds: [buyer.profileId], docSha256: 'b'.repeat(64) });
  const buyerId = buyer.profileId;
  await api.signInDev(buyerId);
  const data = JSON.parse(store.getItem('cla-portal-new:data:v30'));
  data.agreementAcks = data.agreementAcks || []; data.agreementAcks.push({ dealId: 'deal-1', profileId: buyerId, code: 'e_consent', at: new Date().toISOString() });
  store.setItem('cla-portal-new:data:v30', JSON.stringify(data));
  const code = await api.sendSigningCode(rq.id);
  const buyerName = [buyer.name].flat().join(' ') || '';
  await api.signDocument(rq.id, { code: code.demoCode, typedName: buyerName, method: 'drawn', image: PNG, adopt: true });
  await api.signInDev('u-proc');
  let sig = (await api.listSignatureRequests('deal-1')).find((r) => r.id === rq.id);
  ok(sig.status === 'signed' && !sig.signedDocumentId, 'portal-signed request is signed with no copy saved yet');
  const ui = await import('../js/pages/esign-ui.js');
  const saved = await ui.saveSignedCopy(api, sig, doc);
  sig = (await api.listSignatureRequests('deal-1')).find((r) => r.id === rq.id);
  ok(sig.signedDocumentId === saved.id, 'Save signed copy links the saved certificate as the signed copy');
  ok((await api.listDocuments('deal-1')).find((d) => d.id === saved.id).uploadedBy === 'u-proc', 'the hand-saved signed copy is uploaded by the Processor');
  M = { docId: doc.id, reqId: rq.id, signedId: saved.id };
} catch (e) { ok(false, 'manual Save signed copy setup: ' + e.message); }
if (M) {
  const rec = await paint('u-proc', 'received'); const sent = await paint('u-proc', 'sent');
  ok(ids(rec).includes(M.signedId) && !!rowBtn(rec, M.signedId, M.reqId), 'Processor, Received: the hand-saved signed copy is listed with "Save to folder"');
  ok(!ids(sent).includes(M.signedId) && ids(sent).includes(M.docId), 'Processor, Sent: the hand-saved signed copy is not listed; the original is');
}

// ---- other staff who manage folders
for (const [id, label] of [['u-preproc', 'Preprocessor'], ['u-tc', 'Transaction Coordinator'], ['u-adam', 'Admin'], ['u-admin', 'Super admin']]) {
  try {
    const rec = await paint(id, 'received'); const sent = await paint(id, 'sent');
    const mine = id === 'u-proc';
    ok(ids(rec).includes(A.signedId), label + ', Received: the completed copy is listed');
    ok(!!rowBtn(rec, A.signedId, A.reqId) && !!sigBtn(rec, A.reqId), label + ', Received: "Save to folder" on the row and in Signatures');
    ok(!ids(sent).includes(A.signedId) && !sent.querySelector('[data-signed-folder], [data-sigfolder]'), label + ', Sent: no completed copy and no "Save to folder"');
  } catch (e) { ok(false, label + ': ' + e.message); }
}
// ---- roles without the control
for (const [id, label] of [['u-buyer', 'Client-Buyer'], ['u-seller', 'Client-Seller'], ['u-bagent', 'Buyer Agent'], ['u-lagent', 'Listing Agent'], ['u-sp', 'Sales Person'], ['u-team', 'Sales Team']]) {
  for (const t of ['all', 'received', 'sent']) {
    try {
      const root = await paint(id, t);
      ok(!root.querySelector('[data-sigfolder], [data-signed-folder]'), label + ', ' + t + ': no "Save to folder" control');
    } catch (e) { ok(/not|access|found/i.test(e.message), label + ', ' + t + ': cannot open Documents (' + e.message + ')'); }
  }
}
// outside roles: the completed copy is never in their Sent tab (they did not upload it) and they see no more than before
for (const [id, label] of [['u-buyer', 'Client-Buyer'], ['u-seller', 'Client-Seller'], ['u-bagent', 'Buyer Agent'], ['u-lagent', 'Listing Agent']]) {
  try {
    const all = await paint(id, 'all'); const rec = await paint(id, 'received'); const sent = await paint(id, 'sent');
    const seen = new Set([...ids(rec), ...ids(sent)]);
    ok(ids(all).every((x) => seen.has(x)) && [...seen].every((x) => ids(all).includes(x)), label + ': Received and Sent together list exactly the documents in All files');
  } catch (e) { /* cannot open: checked above */ }
}

// ================= hosted-style paging (fake paged adapter) =================
// 260 documents, newest first; odd ones uploaded by the Processor. Two completed copies uploaded by the Processor: one new (row 3),
// one old (row 231). Server Received = not uploaded by the Processor; Sent = uploaded by the Processor (the old split).
{
  const ME = 'u-me';
  const mk = (n) => Array.from({ length: n }, (_, i) => ({ id: 'd' + String(i).padStart(3, '0'), dealId: 'f1', name: 'doc' + i + '.pdf', createdAt: new Date(Date.UTC(2026, 0, 1) + (n - i) * 60000).toISOString(), folderId: null, uploadedBy: i % 2 ? ME : 'u-other', visibility: 'all', description: '' }));
  const all = mk(260);
  all[3].name = 'Addendum - Completed.pdf'; all[231].name = 'Old Addendum - Completed.pdf';
  const sigs = [{ id: 'r1', status: 'signed', signedDocumentId: 'd003', docId: 'd004', docName: 'Addendum.pdf', signers: [] }, { id: 'r2', status: 'signed', signedDocumentId: 'd231', docId: 'd232', docName: 'Old Addendum.pdf', signers: [] }];
  const calls = [];
  const fake = {
    mode: 'supabase',
    async listDocumentsPage(dealId, o) { calls.push(['page', o.from, o.offset, o.limit]); const rows = all.filter((d) => o.from === 'sent' ? d.uploadedBy === o.userId : o.from === 'received' ? d.uploadedBy !== o.userId : true);
      return { rows: rows.slice(o.offset, o.offset + o.limit), total: rows.length, offset: o.offset, limit: o.limit, from: o.from }; },
    async listDocumentsByIds(dealId, want) { calls.push(['byIds', want.length]); return all.filter((d) => want.includes(d.id)); },
    async listDocuments() { calls.push(['full']); return all; },
    async listDealFolderNames() { return []; }, async listDealFolders() { return [{ id: '', name: 'Unfiled', virtual: true, count: all.length }]; },
    async listSignatureRequests() { calls.push(['sigs']); return sigs; }, async listEntityDocRequests() { return []; },
    async getDocumentContent() { return null; },
  };
  const user = { id: ME, role: 'Processor', isAdmin: false };
  const deal = { id: 'f1', participants: [{ id: 'p1', role: 'Client-Buyer', name: 'B' }] };
  const show = async (t) => {
    globalThis.location = { hash: '#/deals/f1/documents?t=' + t }; window.location = globalThis.location;
    const view = await render({ api: fake, user, deal, refresh() {} });
    document.body.innerHTML = '';
    const root = document.body.appendChild(document.createElement('div')); root.innerHTML = String(view.body); view.mount(root);
    await wait(80);
    return root;
  };
  const readAllRows = async (root) => { for (let k = 0; k < 10; k++) { const b = root.querySelector('[data-doc-more-btn]'); if (!b || b.closest('[data-doc-more]').hidden) break; b.dispatchEvent(new window.Event('click')); await wait(80); } return ids(root); };
  calls.length = 0;
  const allRoot = await show('all');
  ok(!calls.some((c) => c[0] === 'byIds'), 'hosted All files: no extra read by id (' + JSON.stringify(calls) + ')');
  const allIds = await readAllRows(allRoot);
  ok(allIds.includes('d003') && allIds.includes('d231') && !!rowBtn(allRoot, 'd003', 'r1'), 'hosted All files: both completed copies listed, with "Save to folder"');

  calls.length = 0;
  const recRoot = await show('received');
  ok(calls.filter((c) => c[0] === 'byIds').length === 1 && calls.filter((c) => c[0] === 'page').length === 1, 'hosted Received: one page read plus one read by id (' + JSON.stringify(calls) + ')');
  let recIds = ids(recRoot);
  ok(recIds.includes('d003'), 'hosted Received: the new completed copy (uploaded by me) is on the first page');
  ok(recIds.indexOf('d003') === recIds.filter((x) => x < 'd003').length, 'hosted Received: it sits in date order');
  ok(!recIds.includes('d231'), 'hosted Received: the old completed copy waits until the rows around it are read');
  const moreTxt = (recRoot.querySelector('[data-doc-more-btn]') || {}).textContent || '';
  const serverReceived = all.filter((d) => d.uploadedBy !== ME).length;
  recIds = await readAllRows(recRoot);
  ok(recIds.includes('d231'), 'hosted Received: after Show more the old completed copy is listed');
  ok(new Set(recIds).size === recIds.length, 'hosted Received: no document listed twice');
  ok(recIds.length === serverReceived + 2, 'hosted Received: count is the server Received count (' + serverReceived + ') + 2 copies of mine = ' + recIds.length);
  ok(recIds.every((x, i) => i === 0 || recIds[i - 1] < x), 'hosted Received: newest first after Show more');
  ok(!!rowBtn(recRoot, 'd231', 'r2'), 'hosted Received: the old completed copy has "Save to folder"');

  const sentRoot = await show('sent');
  const sentIds = await readAllRows(sentRoot);
  const serverSent = all.filter((d) => d.uploadedBy === ME).length;
  ok(!sentIds.includes('d003') && !sentIds.includes('d231'), 'hosted Sent: neither completed copy is listed');
  ok(sentIds.length === serverSent - 2, 'hosted Sent: count is the server Sent count (' + serverSent + ') - 2 = ' + sentIds.length);
  ok(!sentRoot.querySelector('[data-signed-folder], [data-sigfolder]'), 'hosted Sent: no "Save to folder"');
  ok(recIds.length + sentIds.length === allIds.length, 'hosted: Received + Sent = All files');
  void moreTxt;
}

console.log(fail ? fail + ' failed' : 'FF-125 received passed');
if (fail) process.exit(1);
