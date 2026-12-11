/* Follow-up to JN-CRM-TEMPLATES-1. One Save creates one template, even if Save is clicked twice.
 * The attachment message shows only when a file is actually saved. Detach removes a file that is not uploaded yet.
 * Clone warns before it drops unsaved edits. A hosted clone that cannot copy every file says which files are missing.
 * Fake data only. Run: node test/test-crm-template-fixes.js */
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { crmTemplatesSupabase } from '../js/data/supabase-crm-templates.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

const SRC = '11111111-1111-4111-8111-111111111111';
const FLYER = '22222222-2222-4222-8222-222222222222';
const PHOTO = '33333333-3333-4333-8333-333333333333';
const FOLDER = '44444444-4444-4444-8444-444444444444';
const JANINE = '55555555-5555-4555-8555-555555555555';
const tables = {
  crm_email_templates: [{ id: SRC, name: 'Deal follow-up', module: 'opportunity', folder_id: FOLDER, personal_owner: null, subject: 'Hello', kind: 'html', body: '<p>Hi</p>', blocks: [], page_bg: '', status: 'active', retired_at: null, created_by: JANINE, created_at: '2026-11-03T15:00:00Z', modified_by: JANINE, modified_at: '2026-11-03T15:00:00Z' }],
  crm_email_folders: [{ id: FOLDER, name: 'Monthly Campaigns' }],
  crm_email_favorites: [],
  crm_email_template_files: [
    { template_id: SRC, attachment_id: FLYER, detached_at: null },
    { template_id: SRC, attachment_id: PHOTO, detached_at: null },
  ],
  crm_attachments: [
    { id: FLYER, entity: 'template', entity_id: SRC, name: 'Flyer.pdf', mime_type: 'application/pdf', size: 1200, storage_path: 'templates/' + SRC + '/Flyer.pdf' },
    { id: PHOTO, entity: 'template', entity_id: SRC, name: 'Photo.jpg', mime_type: 'image/jpeg', size: 80, storage_path: 'templates/' + SRC + '/Photo.jpg' },
  ],
};
const deletes = [];
function from(table) {
  const q = { filters: [], inserted: null, fail: null };
  const rows = () => (tables[table] || []).filter((row) => q.filters.every((f) => (f.type === 'eq' ? row[f.col] === f.val : (f.val || []).includes(row[f.col]))));
  const apiq = {
    select() { return apiq; },
    eq(col, val) { q.filters.push({ type: 'eq', col, val }); return apiq; },
    in(col, val) { q.filters.push({ type: 'in', col, val }); return apiq; },
    order() { return apiq; },
    insert(row) {
      if (table === 'crm_attachments' && row.name === 'Photo.jpg') { q.fail = { message: 'insert failed' }; return apiq; }
      const saved = { ...row };
      if (!saved.id) saved.id = 'made-' + (tables[table] || []).length;
      (tables[table] ||= []).push(saved);
      q.inserted = saved;
      return apiq;
    },
    update(row) { q.patch = row; return apiq; },
    delete() { deletes.push(table); return apiq; },
    maybeSingle() { const list = q.inserted ? [q.inserted] : rows(); return Promise.resolve({ data: list[0] ? { ...list[0] } : null, error: null }); },
    single() { const list = q.inserted ? [q.inserted] : rows(); return Promise.resolve({ data: list[0] ? { ...list[0] } : null, error: list[0] ? null : { message: 'No row' } }); },
    then(res, rej) { if (q.fail) return Promise.resolve({ data: null, error: q.fail }).then(res, rej); return Promise.resolve({ data: q.inserted ? [q.inserted] : rows().map((r) => ({ ...r })), error: null }).then(res, rej); },
  };
  return apiq;
}
const pass = (r) => { if (r && r.error) throw new Error(r.error.message); return r ? r.data : r; };
const one = async (q) => pass(await q.select('*').single());
const who = { id: JANINE, role: 'Sales Person', isAdmin: false, email: 'sam.demo@example.test', firstName: 'Sam', lastName: 'Demo' };
const hosted = crmTemplatesSupabase({ sb: { from }, ok: pass, camel: (x) => x, me: async () => ({ ...who }), on() {}, one, self: { listCrmAssignees: async () => [{ id: JANINE, name: 'Sam Demo' }] } });

let partial = '';
let partialId = '';
try { await hosted.duplicateCrmEmailTemplate(SRC, { name: 'Partial copy', module: 'lead' }); }
catch (e) { partial = e.message; partialId = e.templateId || ''; }
const copies = tables.crm_email_templates.filter((t) => t.copied_from === SRC);
const copyId = copies[0] && copies[0].id;
const copiedFiles = tables.crm_attachments.filter((a) => a.entity_id === copyId);
ok(copies.length === 1 && partialId === copyId, 'a partial file copy keeps the new template');
ok(partial.includes('Photo.jpg') && partial.includes('were not') && !partial.includes('Flyer.pdf'), 'the message names the file that did not copy');
ok(copiedFiles.length === 1 && copiedFiles[0].name === 'Flyer.pdf', 'the file that copied stays on the new template');
ok(deletes.length === 0, 'the copy is not rolled back by deleting a row');

const domPath = '/tmp/domtest/node_modules/linkedom/worker.js';
const { parseHTML } = await import(domPath);
const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
globalThis.location = { hash: '#/crm/templates/new?module=lead&tab=basic', search: '' };
globalThis.FileReader = class { readAsDataURL() { this.result = 'data:application/pdf;base64,QQ=='; Promise.resolve().then(() => { if (this.onload) this.onload(); }); } };
globalThis.confirm = () => true;
const { templatesPage } = await import('../js/pages/crm-templates.js');
const { toText } = await import('../js/ui.js');

const api = createMockAdapter({ storage: mem(), sessionStorage: mem(), features: { crm: true } });
await api.signInDev('u-admin');
const me = await api.crmMe();
const realCreate = api.createCrmEmailTemplate.bind(api);
const realAdd = api.addCrmTemplateAttachment.bind(api);
let creates = 0;
let adds = 0;
api.createCrmEmailTemplate = async (v) => { creates += 1; return realCreate(v); };
api.addCrmTemplateAttachment = async (id, file) => { adds += 1; return realAdd(id, file); };

const opened = [];
async function draftEditor({ mountTwice = false } = {}) {
  document.body.innerHTML = '';
  location.hash = '#/crm/templates/new?module=lead&tab=basic';
  const started = await templatesPage({ api, me, params: { id: 'new' }, go() {}, refresh() {} });
  const startRoot = document.createElement('div');
  startRoot.innerHTML = String(toText(started.body));
  document.body.appendChild(startRoot);
  started.mount(startRoot);
  startRoot.querySelector('[data-start-plain]').click();
  document.body.innerHTML = '';
  location.hash = '#/crm/templates/draft';
  const view = await templatesPage({ api, me, params: { id: 'draft' }, go: (p) => opened.push(p), refresh() {} });
  const root = document.createElement('div');
  root.innerHTML = String(toText(view.body));
  document.body.appendChild(root);
  view.mount(root);
  if (mountTwice) view.mount(root);
  root.querySelector('[data-tpl-name]').value = 'Welcome note';
  root.querySelector('[data-tpl-subject]').value = 'Hello there';
  return root;
}
async function submitFolder() {
  await tick();
  const form = document.querySelector('#sf-form');
  if (!form) return false;
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  return true;
}
const toastText = () => { const box = document.getElementById('toasts'); return box ? box.textContent : ''; };
const count = async () => (await api.listCrmEmailTemplates()).length;

const blankRoot = await draftEditor();
const beforeBlank = await count();
creates = 0;
blankRoot.querySelector('[data-tpl-name]').value = '   ';
blankRoot.querySelector('[data-save]').click();
await tick();
ok(creates === 0 && (await count()) === beforeBlank && !document.querySelector('#sf-form'), 'a blank name is not saved');
ok(toastText().includes('Template Name is required.') && blankRoot.querySelector('[data-save]').disabled === false, 'the blank name says what to fill in and Save can be used again');

const oneRoot = await draftEditor({ mountTwice: true });
const beforeOne = await count();
creates = 0;
oneRoot.querySelector('[data-save]').click();
ok(await submitFolder(), 'one click opens the folder window');
await tick();
ok(creates === 1 && (await count()) === beforeOne + 1, 'one click creates exactly one template, even if the editor was mounted twice');
ok(opened.length === 1 && opened[0].startsWith('/crm/templates?saved=') && toastText().includes('Template saved'), 'Save leaves the editor and returns to the template list');

const dblRoot = await draftEditor();
const beforeDbl = await count();
creates = 0;
const saveBtn = dblRoot.querySelector('[data-save]');
saveBtn.click();
saveBtn.click();
ok(await submitFolder(), 'a rapid second click does not open a second folder window');
ok(!document.querySelector('#sf-form'), 'the folder window closes after the one Save');
await tick();
ok(creates === 1 && (await count()) === beforeDbl + 1, 'a rapid double click creates exactly one template');

let releaseCreate = null;
api.createCrmEmailTemplate = (v) => new Promise((resolve, reject) => { creates += 1; releaseCreate = () => { realCreate(v).then(resolve, reject); }; });
const flightRoot = await draftEditor();
const beforeFlight = await count();
creates = 0;
flightRoot.querySelector('[data-save]').click();
ok(await submitFolder(), 'the first click still asks for a folder');
await tick();
ok(creates === 1 && flightRoot.querySelector('[data-save]').disabled === true, 'Save is disabled while the first save is still running');
flightRoot.querySelector('[data-save]').click();
await tick();
ok(!document.querySelector('#sf-form') && creates === 1, 'a second click while saving does not start another save');
releaseCreate();
await tick();
ok((await count()) === beforeFlight + 1, 'the in-flight save still creates the one template');
api.createCrmEmailTemplate = async (v) => { creates += 1; return realCreate(v); };

const cancelRoot = await draftEditor();
creates = 0;
cancelRoot.querySelector('[data-save]').click();
await tick();
const closer = document.querySelector('#modal [data-close]');
ok(closer, 'the folder window can be closed');
closer.click();
await tick();
ok(creates === 0 && cancelRoot.querySelector('[data-save]').disabled === false && !document.querySelector('#sf-form'), 'closing the folder window leaves Save ready and creates nothing');

adds = 0;
const plainRoot = await draftEditor();
const beforePlain = await count();
if (document.getElementById('toasts')) document.getElementById('toasts').textContent = '';
plainRoot.querySelector('[data-save]').click();
await submitFolder();
await tick();
ok(adds === 0 && !toastText().includes('CRM attachments are not set up on this portal yet.') && (await count()) === beforePlain + 1, 'a save with no file does not mention attachments');

api.addCrmTemplateAttachment = async () => { adds += 1; throw new Error('CRM attachments are not set up on this portal yet.'); };
const fileRoot = await draftEditor();
const input = fileRoot.querySelector('[data-att-input]');
Object.defineProperty(input, 'files', { configurable: true, value: [{ name: 'Flyer.pdf', type: 'application/pdf', size: 4 }] });
input.dispatchEvent(new window.Event('change', { bubbles: true }));
await tick();
ok(fileRoot.querySelector('[data-att-list]') && fileRoot.textContent.includes('Flyer.pdf'), 'a picked file is listed before the first save');
adds = 0;
if (document.getElementById('toasts')) document.getElementById('toasts').remove();
fileRoot.querySelector('[data-save]').click();
await submitFolder();
await tick();
ok(adds === 1 && toastText().includes('CRM attachments are not set up on this portal yet.'), 'saving a picked file shows the attachment message');

const dropRoot = await draftEditor();
const dropInput = dropRoot.querySelector('[data-att-input]');
Object.defineProperty(dropInput, 'files', { configurable: true, value: [{ name: 'Notes.pdf', type: 'application/pdf', size: 8 }] });
dropInput.dispatchEvent(new window.Event('change', { bubbles: true }));
await tick();
const detach = dropRoot.querySelector('[data-detach]');
ok(detach && detach.dataset.detach.startsWith('pending-'), 'the not-yet-uploaded file has Detach');
detach.click();
await tick();
ok(dropRoot.querySelector('[data-no-atts]') && !dropRoot.textContent.includes('Notes.pdf'), 'Detach removes a file that has not been uploaded yet');
adds = 0;
dropRoot.querySelector('[data-save]').click();
await submitFolder();
await tick();
ok(adds === 0, 'a detached pending file is not uploaded on Save');

document.body.innerHTML = '';
location.hash = '#/crm/templates/et-3';
let asked = 0;
globalThis.confirm = () => { asked += 1; return false; };
const clean = await templatesPage({ api, me, params: { id: 'et-3' }, go: (p) => opened.push(p), refresh() {} });
const cleanRoot = document.createElement('div');
cleanRoot.innerHTML = String(toText(clean.body));
document.body.appendChild(cleanRoot);
clean.mount(cleanRoot);
const beforeClean = await count();
opened.length = 0;
cleanRoot.querySelector('[data-clone-tpl]').click();
await tick();
ok(asked === 0 && document.querySelector('#clone-form'), 'Clone on a saved template does not ask to discard changes');
document.querySelector('[data-clone-cancel]').click();
await tick();

asked = 0;
globalThis.confirm = () => { asked += 1; return false; };
cleanRoot.querySelector('[data-tpl-name]').value = 'Changed name';
cleanRoot.querySelector('[data-tpl-name]').dispatchEvent(new window.Event('input', { bubbles: true }));
cleanRoot.querySelector('[data-clone-tpl]').click();
await tick();
ok(asked === 1 && !document.querySelector('#clone-form') && (await count()) === beforeClean && opened.length === 0, 'Clone with unsaved edits asks before it drops them, and No leaves the template');

asked = 0;
globalThis.confirm = () => { asked += 1; return true; };
cleanRoot.querySelector('[data-clone-tpl]').click();
await tick();
ok(asked === 1 && document.querySelector('#clone-form'), 'Yes on the unsaved warning opens Clone');
document.querySelector('[data-clone-name]').value = 'Kept after warning';
const leadOpt = [...document.querySelector('[data-clone-module]').options].find((o) => o.value === 'lead');
leadOpt.selected = true;
document.querySelector('#clone-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await tick(50);
ok(opened.length === 1 && (await count()) === beforeClean + 1, 'confirming the warning then clones one template');

document.body.innerHTML = '';
if (document.getElementById('toasts')) document.getElementById('toasts').remove();
opened.length = 0;
api.duplicateCrmEmailTemplate = async () => { const err = new Error('The template was copied, but these files were not: Photo.jpg. Open the copy and attach them again.'); err.templateId = 'et-partial'; throw err; };
const warn = await templatesPage({ api, me, params: { id: 'et-3' }, go: (p) => opened.push(p), refresh() {} });
const warnRoot = document.createElement('div');
warnRoot.innerHTML = String(toText(warn.body));
document.body.appendChild(warnRoot);
warn.mount(warnRoot);
globalThis.confirm = () => true;
warnRoot.querySelector('[data-clone-tpl]').click();
await tick();
document.querySelector('#clone-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await tick(50);
ok(toastText().includes('Photo.jpg') && !toastText().includes('Template cloned') && opened[0] === '/crm/templates/et-partial', 'a partial file copy tells the user which file is missing and opens the copy');

console.log(fail ? fail + ' failed' : 'crm template fixes passed');
process.exit(fail ? 1 : 0);
