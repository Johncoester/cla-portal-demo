/* FF-125 (Francis Santos, Dec 15 2026 "Move Received Signed Documents to Folders", Gmail 1a27a086fd178279; confirmed Dec 18 2026
 * 9:21 AM ET, Gmail 1a2898750c0e3ade; tracker row 656): staff get "Save to folder" on a received signed document (the completed
 * copy in the Signatures list and on its own row in Documents) and pick any folder on the file; the folder suggested comes from the
 * document type. The signature request, signed copy link, certificate and signing record are unchanged. Buyers, sellers, agents and
 * sales staff get no control, and the adapter refuses them. No network. Fake data only. */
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
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const refused = async (p, re, m) => { try { await p; ok(false, m + ' (no error)'); } catch (e) { ok(re.test(e.message), m + (re.test(e.message) ? '' : ` (got: ${e.message})`)); } };
// a real PNG (a signature picture), 60 x 20 pixels, big enough to pass the signing checks
const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return ~c >>> 0; };
const chunk = (type, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(type), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const PNG = (() => { const w = 60; const h = 20; const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = (x * 7 + y * 13) % 256; raw[o + 1] = (x * 3) % 256; raw[o + 2] = 120; }
  return 'data:image/png;base64,' + Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64'); })();
const orig = (() => { const p = createPdf({ title: 'Addendum' }); p.page(); p.text(72, 720, 'Page one', { size: 12 }); p.page(); p.text(72, 720, 'Page two', { size: 12 }); return p.bytes(); })();

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
const ui = await import('../js/pages/esign-ui.js');
const { render } = await import('../js/pages/dealdocs.js');

// ---- suggestion by document type
const F = [{ id: 'f1', name: '100 Processing' }, { id: 'f2', name: '200 Title' }, { id: 'f3', name: '300 Payoffs and Invoices' }, { id: 'f4', name: '400 Lender Closing Instructions' },
  { id: 'f5', name: '450 Final Closing Documents' }, { id: 'f6', name: '500 Post Closing - Final Signed Docs' }, { id: 'f7', name: '600 Funds, Agent Commission Wire Instructions' }, { id: 'f8', name: '700 Recorded Documents and Policies' }, { id: '', name: 'Unfiled', virtual: true }];
const sug = (r, docs = []) => ui.signedFolderSuggestion(r, F, docs);
ok(sug({ docId: 'a', docName: 'Contract Addendum.pdf' }) === 'f1', 'an addendum suggests 100 Processing');
ok(sug({ docId: 'a', docName: 'Payoff Letter.pdf' }) === 'f3', 'a payoff suggests 300 Payoffs and Invoices');
ok(sug({ docId: 'a', docName: 'Closing Disclosure.pdf' }) === 'f5', 'a closing disclosure suggests 450 Final Closing Documents');
ok(sug({ docId: 'a', docName: 'ALTA.pdf', docKind: 'alta_buyer' }) === 'f5', 'a buyer ALTA suggests 450 Final Closing Documents');
ok(sug({ docId: 'a', docName: 'Wire Instructions.pdf' }) === 'f7', 'wire instructions suggest 600 Funds');
ok(sug({ docId: 'a', docName: 'Deed.pdf' }) === 'f8', 'a deed suggests 700 Recorded Documents');
ok(sug({ docId: 'a', docName: 'Photo.pdf' }) === 'f6', 'anything else suggests 500 Post Closing - Final Signed Docs');
ok(sug({ docId: 'a', docName: 'Photo.pdf' }, []) === 'f6', 'no original document loaded: still a sensible suggestion');
ok(ui.signedFolderSuggestion({ docId: 'a', docName: 'Deed.pdf' }, [{ id: 'x', name: 'Misc' }], []) === '', 'no matching folder: nothing pre-selected');
ok(sug({ docId: 'a', docName: 'Scan.pdf' }, [{ id: 'a', docType: 'Payoff statement' }]) === 'f3', 'the original document type is used before its name');

// ---- a completed signed document on deal-1
await api.signInDev('u-proc');
const doc = await api.addDocument('deal-1', { name: 'Addendum (FAKE).pdf', mimeType: 'application/pdf', size: orig.length, dataUrl: bytesToDataUrl(orig), visibility: 'all', docType: 'Contract / addendum' });
const cands = await api.listSignatureCandidates(doc.id);
const buyer = cands.find((p) => p.roleLabel === 'Client-Buyer' && p.canSee && p.hasEmail);
const rq = await api.requestSignature(doc.id, { signerIds: [buyer.profileId], docSha256: 'a'.repeat(64),
  fields: [{ signerId: buyer.profileId, kind: 'signature', page: 1, x: 0.1, y: 0.5 }, { signerId: buyer.profileId, kind: 'date', page: 1, x: 0.6, y: 0.5 }] });
const box = await api.listOutbox();
const tok = (() => { const o = box.find((z) => z.templateKey === 'esign_request' && z.toProfileId === buyer.profileId && z.body.includes('Addendum')); const m = o && /#\/sign\/([A-Za-z0-9_-]{43})/.exec(o.body); return m && m[1]; })();
ok(!!tok, 'the buyer got a signing link');
const v = await api.openSigningRoom(tok);
const values = Object.fromEntries(v.fields.map((f) => [f.id, f.kind === 'date' ? '12/21/2026' : f.kind]));
const fin = await api.finishSigningRoom(tok, { consent: true, typedName: 'Buyer', initials: 'B', method: 'drawn', signatureImage: PNG, initialsImage: PNG, values });
ok(fin.allSigned && fin.completed, 'the buyer signs and the completed PDF is made');
await api.signInDev('u-proc');
let sig = (await api.listSignatureRequests('deal-1')).find((r) => r.id === rq.id);
ok(sig.status === 'signed' && !!sig.signedDocumentId, 'the request is signed and points at the completed copy');
const signedId = sig.signedDocumentId;
const folders = (await api.listDealFolders('deal-1')).filter((f) => !f.virtual);
ok(folders.length >= 5, `deal-1 has folders (${folders.length})`);
const folderNamed = (re) => folders.find((f) => re.test(f.name));
const processing = folderNamed(/Contract & addenda/) || folders[0];
const finalSigned = folderNamed(/^Closing$/) || folders[folders.length - 1];

async function paint(userId, hash = '#/deals/deal-1/documents') {
  await api.signInDev(userId);
  const session = await api.getSession();
  const deal = await api.getDeal('deal-1');
  globalThis.location = { hash }; window.location = globalThis.location;
  let refreshed = 0;
  const view = await render({ api, user: session, deal, refresh() { refreshed++; } });
  document.body.innerHTML = '';
  const root = document.body.appendChild(document.createElement('div'));
  root.innerHTML = String(view.body);
  view.mount(root);
  await wait(40);
  return { root, refreshed: () => refreshed };
}
const sigBtn = (root) => root.querySelector(`#sigtable [data-sigfolder="${rq.id}"]`);
const rowBtn = (root) => root.querySelector(`tr[data-doc-item="${signedId}"] [data-signed-folder="${rq.id}"]`);

// ---- staff roles see the control
for (const [id, label] of [['u-proc', 'Processor'], ['u-preproc', 'Preprocessor'], ['u-tc', 'Transaction Coordinator'], ['u-adam', 'Admin'], ['u-admin', 'Super admin']]) {
  try {
    const { root } = await paint(id);
    ok(!!sigBtn(root), `${label}: "Save to folder" shows on the signed document in Signatures`);
    ok(!!rowBtn(root), `${label}: "Save to folder" shows on the signed document's row in Documents`);
  } catch (e) { ok(false, `${label}: page renders (${e.message})`); }
}
// ---- outside roles and sales do not
for (const [id, label] of [['u-buyer', 'Client-Buyer'], ['u-seller', 'Client-Seller'], ['u-bagent', 'Buyer Agent'], ['u-lagent', 'Listing Agent'], ['u-sp', 'Sales Person'], ['u-team', 'Sales Team']]) {
  try {
    const { root } = await paint(id);
    ok(!root.querySelector('[data-sigfolder], [data-signed-folder]'), `${label}: no "Save to folder" control`);
  } catch (e) { ok(/not|access|found/i.test(e.message), `${label}: cannot open the Documents page (${e.message})`); }
  await api.signInDev(id);
  await refused(api.moveDocument(signedId, processing.id), /only|view-only|not|cannot/i, `${label}: the adapter refuses moving the signed document`);
}
await api.signInDev('u-proc');
let docs = await api.listDocuments('deal-1');
ok(!docs.find((d) => d.id === signedId).folderId, 'after the refused attempts the signed document is still Unfiled');

// ---- processor saves it to a folder
let p = await paint('u-proc');
ok(/Folder: Unfiled/.test((p.root.querySelector(`[data-sig-folder-now="${rq.id}"]`) || {}).textContent || ''), 'Signatures shows the signed document is Unfiled');
const certBefore = await api.getSignatureCertificate(rq.id);
sigBtn(p.root).click(); await wait(20);
let form = document.querySelector('[data-sig-folder-form]');
ok(!!form, 'the "Save signed document to folder" popup opens');
const pick = form && form.querySelector('[data-sig-folder-pick]');
ok(pick && [...pick.options].some((o) => o.value === '') && folders.every((f) => [...pick.options].some((o) => o.value === f.id)), 'the popup lists Unfiled and every folder on the file');
ok(pick && pick.value === processing.id, 'an addendum pre-selects the Contract & addenda folder (older orders) or 100 Processing');
ok(!!form.querySelector('[data-sig-folder-suggested]'), 'the popup says which folder is suggested from the document type');
// same folder (Unfiled) is refused with a plain message
[...pick.options].forEach((o) => { if (o.value === '') o.setAttribute('selected', ''); else o.removeAttribute('selected'); });
form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await wait(30);
ok(/already in that folder/.test(form.querySelector('[data-sig-folder-err]').textContent), 'choosing the folder it is already in says so and does not save');
// choose another folder by hand
[...pick.options].forEach((o) => { if (o.value === finalSigned.id) o.setAttribute('selected', ''); else o.removeAttribute('selected'); });
form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await wait(60);
ok(!document.querySelector('[data-sig-folder-form]'), 'saving closes the popup');
ok(p.refreshed() >= 1, 'the Documents page refreshes right away');
await api.signInDev('u-proc');
docs = await api.listDocuments('deal-1');
const moved = docs.find((d) => d.id === signedId);
ok(moved.folderId === finalSigned.id, `the signed document is now in ${finalSigned.name}`);
sig = (await api.listSignatureRequests('deal-1')).find((r) => r.id === rq.id);
ok(sig.signedDocumentId === signedId && sig.status === 'signed', 'the request still points at the same signed copy');
const certAfter = await api.getSignatureCertificate(rq.id);
ok(JSON.stringify(certAfter.events) === JSON.stringify(certBefore.events) && certAfter.docSha256 === certBefore.docSha256, 'the signing record and certificate are unchanged');
const content = await api.getDocumentContent(signedId);
ok(!!(content && (content.dataUrl || content.blob)), 'the signed PDF itself is unchanged and still opens');
const act = await api.listActivity('deal-1', {});
ok(((act && act.items) || act || []).some((a) => a.action === 'document.moved' && /Completed/.test(a.detail || '')), 'the move is logged in the file activity');

p = await paint('u-proc');
ok(new RegExp('Folder: ' + finalSigned.name.replace(/[-]/g, '\\-')).test((p.root.querySelector(`[data-sig-folder-now="${rq.id}"]`) || {}).textContent || ''), 'Signatures shows the new folder');
const rowFolder = p.root.querySelector(`tr[data-doc-item="${signedId}"]`);
ok(rowFolder && rowFolder.textContent.includes(finalSigned.name), 'the Documents row shows the new folder');
// move back from the document row button
rowBtn(p.root).click(); await wait(20);
form = document.querySelector('[data-sig-folder-form]');
ok(!!form && [...form.querySelector('[data-sig-folder-pick]').options].some((o) => o.value === finalSigned.id && o.hasAttribute('selected')), 'the row button opens the popup with the current folder selected');
[...form.querySelector('[data-sig-folder-pick]').options].forEach((o) => { if (o.value === processing.id) o.setAttribute('selected', ''); else o.removeAttribute('selected'); });
form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await wait(60);
await api.signInDev('u-proc');
ok((await api.listDocuments('deal-1')).find((d) => d.id === signedId).folderId === processing.id, 'staff can move it again to another folder');
// folder from another file is refused
await refused(api.moveDocument(signedId, 'no-such-folder'), /folder/i, 'a folder that is not on this file is refused');

console.log(fail ? fail + ' failed' : 'FF-125 passed');
if (fail) process.exit(1);
