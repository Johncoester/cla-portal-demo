/* MF-091 (Matt, Dec 1): on a phone, Miscellaneous/Other must stay selected and upload.
 * A blank document type is still refused for a buyer, seller, and agent. The file stays in the list.
 * Staff may still upload with no type. Fake rows only. No hosted database. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { DOC_TYPE_REQUIRED, resolveDocType, docTypeAfterFileClear, uploadTypeResult, choiceFromTypeSelect } from '../js/data/document-type.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

ok(resolveDocType('Other', '') === 'Other' && resolveDocType('Miscellaneous/Other', '') === 'Other' && resolveDocType('Misc', '') === 'Other' && resolveDocType('miscellaneous / other', '  ') === 'Other', 'Miscellaneous/Other, Misc, and a blank free-text box are the Misc type');
ok(resolveDocType('Other', 'Surveyor letter') === 'Surveyor letter' && resolveDocType('Misc', 'Surveyor letter') === 'Surveyor letter', 'a real free-text label is still stored after Misc');
ok(resolveDocType('Other', 'Misc') === 'Other' && resolveDocType('Other', 'Miscellaneous/Other') === 'Other', 'typing Misc in the free-text box is the same as leaving it blank');
ok(resolveDocType('', '') === '' && resolveDocType('', 'Surveyor letter') === '' && resolveDocType('Deed', 'ignored') === 'Deed' && resolveDocType('Contract / addendum', '') === 'Contract / addendum', 'a blank choice is still empty and a listed type is unchanged');
ok(docTypeAfterFileClear('Other', '') === 'Other' && docTypeAfterFileClear('Contract / addendum', '') === 'Contract / addendum' && docTypeAfterFileClear('Other', 'Deed') === 'Deed' && docTypeAfterFileClear('', '') === '', 'clearing the file box on a phone keeps a chosen type and does not invent one');
ok(uploadTypeResult({ choice: '', freeText: '', required: true }).error === DOC_TYPE_REQUIRED && uploadTypeResult({ choice: 'Other', freeText: '', required: true }).docType === 'Other' && uploadTypeResult({ choice: 'Miscellaneous/Other', freeText: '', required: true }).error === '' && uploadTypeResult({ choice: '', freeText: '', required: false }).error === '' && uploadTypeResult({ choice: '', freeText: '', required: false }).docType === '', 'buyers must choose a type; Misc counts; staff may leave it blank');

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
globalThis.Event = window.Event; globalThis.MouseEvent = window.MouseEvent;
globalThis.location = { hash: '#/deals/deal-1/documents' };
globalThis.FileReader = class { readAsDataURL() { this.result = 'data:image/heic;base64,QQ=='; if (this.onload) this.onload(); } };
globalThis.FormData = class { constructor(form) { this.pairs = []; form.querySelectorAll('input, select, textarea').forEach((el) => { if (!el.name || el.type === 'file') return; if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) return; this.pairs.push([el.name, 'value' in el ? el.value : '']); }); } entries() { return this.pairs[Symbol.iterator](); } };
const { render } = await import('../js/pages/dealdocs.js');
const pageSrc = await import('node:fs').then((fs) => fs.readFileSync(new URL('../js/pages/dealdocs.js', import.meta.url), 'utf8'));
const css = await import('node:fs').then((fs) => fs.readFileSync(new URL('../css/portal.css', import.meta.url), 'utf8'));
ok(pageSrc.includes('doc-type-field') && !pageSrc.includes('<label class="span2">Document type<select'), 'the document type menu is not inside its label');
ok(/@media \(max-width: 700px\) \{ #uf input, #uf select/.test(css) && css.includes('font-size: 16px'), 'on a phone the upload fields are 16px so the phone does not zoom and drop the choice');

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
const posted = [];
const realAdd = api.addDocument.bind(api);
api.addDocument = async (id, file) => { posted.push({ id, ...file }); return realAdd(id, file); };

function scopeUser(session, deal) {
  if (session.role === 'Outside user' && deal.myRole) return { ...session, role: deal.myRole, roles: deal.myRoles || [deal.myRole], accountRole: session.role };
  return session;
}
async function openUpload(userId) {
  posted.length = 0;
  await api.signInDev(userId);
  const session = await api.getSession();
  const deal = await api.getDeal('deal-1');
  const user = scopeUser(session, deal);
  document.body.innerHTML = '';
  const view = await render({ api, user, deal, refresh() {} });
  document.body.innerHTML = String(view.body);
  view.mount(document.body);
  document.querySelector('#upbtn').click();
  const form = document.querySelector('#uf');
  const sel = form.querySelector('[data-doc-type]');
  ok(sel && sel.parentElement.tagName !== 'LABEL' && sel.options[1].textContent === 'Miscellaneous/Other' && sel.options[1].value === 'Other', user.role + ' sees Miscellaneous/Other as its own choice, not inside the label');
  return { user, form, sel };
}
function chooseFile(form, name) {
  const input = form.querySelector('[data-upload-files]');
  const file = { name, size: 1200, type: 'image/heic', lastModified: 1 };
  try { Object.defineProperty(input, 'files', { configurable: true, get() { return this._files || []; } }); } catch (e) { /* already defined */ }
  input._files = [file];
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
  return file;
}
function pickType(sel, value) {
  const opt = [...sel.options].find((o) => o.value === value);
  if (opt) opt.selected = true;
  else sel.selectedIndex = 0;
  sel.dispatchEvent(new window.Event('change', { bubbles: true }));
}
function submit(form) { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); }

const buyer = await openUpload('u-buyer');
ok(buyer.user.role === 'Client-Buyer', 'the buyer is on the file as the buyer');
chooseFile(buyer.form, 'IMG_2048.HEIC');
pickType(buyer.sel, '');
submit(buyer.form);
await new Promise((r) => setTimeout(r, 20));
const keptName = buyer.form.querySelector('[data-upload-name]');
ok(posted.length === 0 && buyer.form.querySelector('[data-upload-err]').textContent === DOC_TYPE_REQUIRED && keptName && keptName.value === 'IMG_2048.HEIC', 'a buyer with no document type is told to choose one and the phone photo stays');

buyer.form.querySelector('[data-upload-clear]').click();
pickType(buyer.sel, 'Other');
ok(!buyer.form.querySelector('[data-doc-free]').hidden, 'choosing Miscellaneous/Other still shows the free-text box');
const input = buyer.form.querySelector('[data-upload-files]');
Object.defineProperty(input, 'value', { configurable: true, get() { return ''; }, set(v) { if (v === '') pickType(buyer.sel, ''); } });
input._files = [{ name: 'photo.heic', size: 800, type: 'image/heic', lastModified: 2 }];
input.dispatchEvent(new window.Event('change', { bubbles: true }));
ok(choiceFromTypeSelect(buyer.sel) === 'Other', 'clearing the file box on a phone puts Miscellaneous/Other back');
submit(buyer.form);
await new Promise((r) => setTimeout(r, 30));
ok(posted.length === 1 && posted[0].docType === 'Other' && posted[0].name === 'photo.heic', 'a buyer who selected Misc uploads the photo as Other');

const seller = await openUpload('u-seller');
ok(seller.user.role === 'Client-Seller', 'the seller is on the file as the seller');
pickType(seller.sel, 'Other');
seller.form.querySelector('[name="docTypeFree"]').value = 'Miscellaneous/Other';
chooseFile(seller.form, 'deed-copy.pdf');
submit(seller.form);
await new Promise((r) => setTimeout(r, 30));
ok(posted.length === 1 && posted[0].docType === 'Other', 'a seller who types Miscellaneous/Other in the free-text box still uploads as Misc');

const agent = await openUpload('u-bagent');
ok(agent.user.role === 'Buyer Agent', 'the buyer agent is on the file as the buyer agent');
pickType(agent.sel, '');
chooseFile(agent.form, 'note.pdf');
submit(agent.form);
await new Promise((r) => setTimeout(r, 20));
ok(posted.length === 0 && agent.form.querySelector('[data-upload-err]').textContent === DOC_TYPE_REQUIRED, 'an agent still has to choose a document type');
pickType(agent.sel, 'Contract / addendum');
submit(agent.form);
await new Promise((r) => setTimeout(r, 30));
ok(posted.length === 1 && posted[0].docType === 'Contract / addendum', 'a listed type other than Misc is stored as that type');

const listing = await openUpload('u-lagent');
ok(listing.user.role === 'Listing Agent', 'the listing agent is on the file as the listing agent');
pickType(listing.sel, 'Other');
chooseFile(listing.form, 'listing-misc.pdf');
submit(listing.form);
await new Promise((r) => setTimeout(r, 30));
ok(posted.length === 1 && posted[0].docType === 'Other', 'a listing agent who selects Misc uploads as Other');

const staff = await openUpload('u-proc');
ok(staff.user.role === 'Processor', 'the processor is staff on the file');
pickType(staff.sel, '');
chooseFile(staff.form, 'staff-note.pdf');
submit(staff.form);
await new Promise((r) => setTimeout(r, 30));
ok(posted.length === 1 && posted[0].docType === '', 'staff can still upload with no document type');

console.log(fail ? 'mf-091: ' + fail + ' failed' : 'mf-091: passed');
if (fail) process.exit(1);
