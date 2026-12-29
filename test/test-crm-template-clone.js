/* JN-CRM-TEMPLATES-1. Janine Santos asked for Clone on a CRM email template.
 * Same module and a different module each make a new template. The new name and module are the ones asked for.
 * The copy is owned by the person who cloned it. The original is unchanged. A Processor cannot clone.
 * Fake data only. The hosted copy is exercised with a fake client: no network and no database.
 * Run: node --import ./test/register-supabase-fake.mjs test/test-crm-template-clone.js */
import { readFileSync } from 'node:fs';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { crmTemplatesSupabase } from '../js/data/supabase-crm-templates.js';

const read = (rel) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const snap = (t) => ({ id: t.id, name: t.name, module: t.module, subject: t.subject, body: t.body || '', blocks: t.blocks || [], folderId: t.folderId, createdBy: t.createdBy, files: (t.attachments || []).map((a) => a.id).sort() });

const api = createMockAdapter({ storage: mem(), sessionStorage: mem(), features: { crm: true } });
await api.signInDev('u-admin');
const admin = await api.crmMe();
ok(admin.role === 'Super admin' && admin.isAdmin === true && admin.canEdit === true, 'King John is a Super admin who can change the CRM');
const before = await api.getCrmEmailTemplate('et-3');
const beforeSnap = snap(before);
const beforeCount = (await api.listCrmEmailTemplates()).length;
ok(before.module === 'lead' && before.subject.includes('${Leads.First Name}') && before.attachments.length === 1, 'the sample lead template keeps its merge field and its flyer');

let blank = '';
try { await api.duplicateCrmEmailTemplate('et-3', { name: '   ', module: 'lead' }); } catch (e) { blank = e.message; }
ok(blank === 'Template Name is required.' && (await api.listCrmEmailTemplates()).length === beforeCount, 'a blank name is refused and nothing is saved');

const sameMod = await api.duplicateCrmEmailTemplate('et-3', { name: 'Locations for leads', module: 'lead' });
ok(sameMod.id !== 'et-3' && sameMod.name === 'Locations for leads' && sameMod.module === 'lead' && sameMod.createdBy === 'u-admin', 'same-module clone is a new lead template owned by the Super admin');
ok(sameMod.subject === before.subject && sameMod.body === before.body && sameMod.folderId === before.folderId && sameMod.attachments.length === 1 && sameMod.attachments[0].name === before.attachments[0].name, 'the copy keeps the subject, the email, the folder, and the attachment');
ok(same(snap(await api.getCrmEmailTemplate('et-3')), beforeSnap), 'the original lead template is unchanged after a same-module clone');

const cross = await api.duplicateCrmEmailTemplate('et-3', { name: 'Locations for clients', module: 'contact' });
ok(cross.id !== 'et-3' && cross.id !== sameMod.id && cross.name === 'Locations for clients' && cross.module === 'contact' && cross.createdBy === 'u-admin', 'a lead template can be cloned onto Clients');
ok(cross.subject.includes('${Leads.First Name}') && cross.body === before.body && cross.attachments.length === 1, 'merge fields and the email stay as written, and the flyer comes along');
ok(same(snap(await api.getCrmEmailTemplate('et-3')), beforeSnap), 'the original is unchanged after a cross-module clone');

await api.signInDev('u-sp');
const sales = await api.crmMe();
ok(sales.role === 'Sales Person' && sales.canEdit === true, 'Sam Salesperson can change the CRM');
const sam = await api.duplicateCrmEmailTemplate('et-3', { name: 'Sam locations', module: 'opportunity' });
ok(sam.module === 'opportunity' && sam.createdBy === 'u-sp' && sam.name === 'Sam locations' && sam.subject === before.subject, 'a Sales person owns the copy, on the module they picked');
ok(same(snap(await api.getCrmEmailTemplate('et-3')), beforeSnap), 'the original is unchanged after the Sales person clones it');

await api.detachCrmTemplateAttachment(sam.id, sam.attachments[0].id, true);
const noFile = await api.duplicateCrmEmailTemplate(sam.id, { name: 'Sam locations plain', module: 'lead' });
ok(noFile.attachments.length === 0 && noFile.module === 'lead' && noFile.createdBy === 'u-sp', 'a detached file is not on the clone');

const countBeforeProcessor = (await api.listCrmEmailTemplates()).length;
await api.signInDev('u-proc');
const proc = await api.crmMe();
ok(proc.role === 'Processor' && proc.canEdit === false, 'Pat-style Processor (Paula) is read-only in the CRM');
let refused = '';
try { await api.duplicateCrmEmailTemplate('et-3', { name: 'Processor copy', module: 'account' }); } catch (e) { refused = e.message; }
ok(refused === 'The Processor has read-only access to the CRM.' && (await api.listCrmEmailTemplates()).length === countBeforeProcessor, 'a Processor cannot clone, and no template is added');
ok(same(snap(await api.getCrmEmailTemplate('et-3')), beforeSnap), 'the original is unchanged after the Processor is refused');

let badModule = '';
await api.signInDev('u-admin');
try { await api.duplicateCrmEmailTemplate('et-3', { name: 'Onto a report', module: 'report' }); } catch (e) { badModule = e.message; }
ok(badModule === 'Choose the module (Leads, Clients, Companies, Opportunities or Deals).', 'a report is not an email-template module');

const shared = await api.duplicateCrmEmailTemplate('et-3', { name: 'Shared flyer', module: 'contact' });
const sharedFile = shared.attachments[0].id;
await api.detachCrmTemplateAttachment('et-3', sharedFile, true);
const sharedAfter = await api.getCrmEmailTemplate(shared.id);
ok(sharedAfter.attachments.some((a) => a.id === sharedFile), 'detaching the original leaves the file on the clone');
await api.retireCrmEmailTemplate('et-3', true);
const kept = await api.getCrmAttachmentContent(sharedFile);
ok(kept && kept.name.includes('Closing Locations') && (await api.getCrmEmailTemplate(shared.id)).attachments.some((a) => a.id === sharedFile), 'retiring the original does not remove the stored file the clone still uses');
await api.retireCrmEmailTemplate('et-3', false);

// Hosted path: a fake client. Clone copies the template row and a new attachment row that points at the same stored file.
const SRC = '11111111-1111-4111-8111-111111111111';
const FILE = '22222222-2222-4222-8222-222222222222';
const DETACHED = '33333333-3333-4333-8333-333333333333';
const FOLDER = '44444444-4444-4444-8444-444444444444';
const JANINE = '55555555-5555-4555-8555-555555555555';
const sourceRow = { id: SRC, name: 'Deal follow-up', module: 'opportunity', folder_id: FOLDER, personal_owner: null, subject: 'Hello ${Opportunities.Opportunity Name}', kind: 'html', body: '<p>${Opportunities.Opportunity Name}</p>', blocks: [], page_bg: '', status: 'active', retired_at: null, created_by: '66666666-6666-4666-8666-666666666666', created_at: '2026-11-03T15:00:00Z', modified_by: '66666666-6666-4666-8666-666666666666', modified_at: '2026-11-03T15:00:00Z' };
const sourceBefore = JSON.parse(JSON.stringify(sourceRow));
const tables = {
  crm_email_templates: [sourceRow],
  crm_email_folders: [{ id: FOLDER, name: 'Monthly Campaigns' }],
  crm_email_favorites: [],
  crm_email_template_files: [
    { template_id: SRC, attachment_id: FILE, detached_at: null },
    { template_id: SRC, attachment_id: DETACHED, detached_at: '2026-11-04T00:00:00Z' },
  ],
  crm_attachments: [
    { id: FILE, entity: 'template', entity_id: SRC, name: 'Flyer.pdf', mime_type: 'application/pdf', size: 1200, storage_path: 'templates/' + SRC + '/Flyer.pdf' },
    { id: DETACHED, entity: 'template', entity_id: SRC, name: 'Old.png', mime_type: 'image/png', size: 80, storage_path: 'templates/' + SRC + '/Old.png' },
  ],
};
const calls = [];
const storageCalls = [];
function from(table) {
  const q = { filters: [], inserted: null };
  const rows = () => { const list = (tables[table] || []).filter((row) => q.filters.every((f) => (f.type === 'eq' ? row[f.col] === f.val : (f.val || []).includes(row[f.col])))); if (q.patch) list.forEach((r) => Object.assign(r, q.patch)); return list; };
  const apiq = {
    select() { return apiq; },
    eq(col, val) { q.filters.push({ type: 'eq', col, val }); return apiq; },
    in(col, val) { q.filters.push({ type: 'in', col, val }); return apiq; },
    order() { return apiq; },
    insert(row) {
      const saved = { ...row };
      if (!saved.id) saved.id = 'made-' + (tables[table] || []).length;
      (tables[table] ||= []).push(saved);
      q.inserted = saved;
      calls.push({ table, op: 'insert', row: saved });
      return apiq;
    },
    update(row) { q.patch = row; calls.push({ table, op: 'update', row }); return apiq; },
    delete() { calls.push({ table, op: 'delete' }); return apiq; },
    maybeSingle() { const list = q.inserted ? [q.inserted] : rows(); return Promise.resolve({ data: list[0] ? { ...list[0] } : null, error: null }); },
    single() { const list = q.inserted ? [q.inserted] : rows(); return Promise.resolve({ data: list[0] ? { ...list[0] } : null, error: list[0] ? null : { message: 'No row' } }); },
    then(res, rej) { return Promise.resolve({ data: q.inserted ? [q.inserted] : rows().map((r) => ({ ...r })), error: null }).then(res, rej); },
  };
  return apiq;
}
const pass = (r) => { if (r && r.error) throw new Error(r.error.message); return r ? r.data : r; };
const one = async (q) => pass(await q.select('*').single());
let who = { id: JANINE, role: 'Sales Person', isAdmin: false, email: 'sam.demo@example.test', firstName: 'Sam', lastName: 'Demo' };
const hosted = crmTemplatesSupabase({ sb: { from, storage: { from(bucket) { return { remove(path) { storageCalls.push({ bucket, op: 'remove', path }); return Promise.resolve({ data: null, error: null }); }, upload() { storageCalls.push({ bucket, op: 'upload' }); return Promise.resolve({ data: null, error: null }); }, download() { storageCalls.push({ bucket, op: 'download' }); return Promise.resolve({ data: null, error: null }); } }; } } }, ok: pass, camel: (x) => x, me: async () => ({ ...who }), on() {}, one, self: { listCrmAssignees: async () => [{ id: JANINE, name: 'Sam Demo' }, { id: sourceRow.created_by, name: 'Janine Santos' }] } });

calls.length = 0;
let hostedBlank = '';
try { await hosted.duplicateCrmEmailTemplate(SRC, { name: '  ', module: 'lead' }); } catch (e) { hostedBlank = e.message; }
ok(hostedBlank === 'Template Name is required.' && calls.length === 0, 'hosted clone refuses a blank name before any request');

calls.length = 0;
const hostedCopy = await hosted.duplicateCrmEmailTemplate(SRC, { name: 'Lead follow-up', module: 'lead' });
const templateInsert = calls.find((c) => c.table === 'crm_email_templates' && c.op === 'insert');
const fileInserts = calls.filter((c) => c.table === 'crm_attachments' && c.op === 'insert');
const linkInserts = calls.filter((c) => c.table === 'crm_email_template_files' && c.op === 'insert');
ok(hostedCopy.id !== SRC && hostedCopy.name === 'Lead follow-up' && hostedCopy.module === 'lead' && hostedCopy.createdBy === JANINE, 'hosted clone is a new lead template owned by the current user');
ok(hostedCopy.subject === sourceBefore.subject && hostedCopy.body === sourceBefore.body && templateInsert && templateInsert.row.module === 'lead' && templateInsert.row.copied_from === SRC && templateInsert.row.folder_id === FOLDER, 'hosted clone keeps the subject, the email, and the folder');
ok(fileInserts.length === 1 && fileInserts[0].row.entity === 'template' && fileInserts[0].row.entity_id === hostedCopy.id && fileInserts[0].row.storage_path === 'templates/' + SRC + '/Flyer.pdf' && fileInserts[0].row.id !== FILE, 'hosted clone adds an attachment row for the new template that points at the same stored file');
ok(linkInserts.length === 1 && linkInserts[0].row.template_id === hostedCopy.id && linkInserts[0].row.attachment_id === fileInserts[0].row.id, 'hosted clone links that new attachment, and not the detached file');
ok(same(sourceRow, sourceBefore) && tables.crm_email_template_files.filter((l) => l.template_id === SRC).length === 2, 'the hosted original template and its file links are unchanged');
ok(!calls.some((c) => c.op === 'update'), 'hosted clone does not update any row');

const oppAgain = await hosted.duplicateCrmEmailTemplate(SRC, { name: 'Still a deal note', module: 'opportunity' });
ok(oppAgain.module === 'opportunity' && oppAgain.name === 'Still a deal note' && oppAgain.createdBy === JANINE && oppAgain.id !== SRC, 'hosted clone can stay on the same module');

who = { id: '77777777-7777-4777-8777-777777777777', role: 'Processor', isAdmin: false, email: 'pat.demo@example.test', firstName: 'Pat', lastName: 'Demo' };
const insertsBefore = calls.filter((c) => c.op === 'insert').length;
let hostedRefused = '';
try { await hosted.duplicateCrmEmailTemplate(SRC, { name: 'Pat copy', module: 'lead' }); } catch (e) { hostedRefused = e.message; }
ok(hostedRefused === 'The Processor has read-only access to the CRM.' && calls.filter((c) => c.op === 'insert').length === insertsBefore, 'a Processor is refused on the hosted path and nothing is inserted');

who = { id: JANINE, role: 'Sales Person', isAdmin: false, email: 'sam.demo@example.test', firstName: 'Sam', lastName: 'Demo' };
const sharedPath = 'templates/' + SRC + '/Flyer.pdf';
const copyFile = tables.crm_attachments.find((a) => a.entity_id === hostedCopy.id);
await hosted.detachCrmTemplateAttachment(SRC, FILE, true);
await hosted.retireCrmEmailTemplate(SRC, true);
const stillShared = tables.crm_attachments.filter((a) => a.storage_path === sharedPath);
ok(stillShared.length >= 2 && stillShared.some((a) => a.id === FILE) && stillShared.some((a) => a.id === copyFile.id), 'detaching and retiring the original leaves every file row that shares the stored path');
ok(tables.crm_email_template_files.some((l) => l.template_id === hostedCopy.id && l.attachment_id === copyFile.id && !l.detached_at), 'the clone still has its file link after the original is detached and retired');
ok(storageCalls.length === 0 && !calls.some((c) => c.op === 'delete'), 'detach and retire do not remove the stored file or delete a row');

const pageSrc = read('js/pages/crm-templates.js');
ok(pageSrc.includes('data-clone-tpl') && pageSrc.includes('data-clone-name') && pageSrc.includes('data-clone-module') && pageSrc.includes('aria-label="Clone"'), 'the template view has a Clone control that asks for a name and a module');
const hostedSrc = read('js/data/supabase-crm-templates.js');
const mockSrc = read('js/data/mock-part-crm-templates.js');
const crmSrc = read('js/data/supabase-crm.js');
const emailSql = read('supabase/migrations/20261105222930_crm_email_templates.sql');
const attSql = read('supabase/migrations/20261105222920_crm_zoho.sql');
// JN-CRM-SIGNATURE-IMG: the only storage calls are an upload to the email image bucket and its public address.
ok(hostedSrc.split('storage.from(').length === 2 && hostedSrc.includes('sb.storage.from(EMAIL_IMAGE_BUCKET)') && !/bucket\.(remove|update|move|createSignedUrl)/.test(hostedSrc) && !mockSrc.includes('storage.from') && !/storage\.from\(['"]crm['"]\)\.remove/.test(crmSrc), 'template detach, retire, and the CRM file calls do not remove a stored file');
ok(emailSql.includes("if tg_op = 'DELETE'") && emailSql.includes('never deleted') && attSql.includes('Attachments are kept as uploaded') && attSql.includes("t = 'crm_attachments' then ''"), 'the database refuses to delete a template, a file link, or an attachment row');
ok(pageSrc.includes('me.canEdit && t.id') && pageSrc.includes('data-clone-tpl'), 'Clone is offered only to someone who can change the CRM');

const domPath = '/tmp/domtest/node_modules/linkedom/worker.js';
let dom;
try { dom = await import(domPath); } catch (e) { dom = null; }
if (!dom) { console.log('SKIP UI render (linkedom not installed)'); }
else {
  const { parseHTML } = dom;
  const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
  globalThis.window = window; globalThis.document = document;
  globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
  globalThis.location = { hash: '#/crm/templates/et-3', search: '' };
  const { templatesPage } = await import('../js/pages/crm-templates.js');
  const { toText } = await import('../js/ui.js');
  const ui = createMockAdapter({ storage: mem(), sessionStorage: mem(), features: { crm: true } });
  await ui.signInDev('u-sp');
  const me = await ui.crmMe();
  const opened = [];
  const view = await templatesPage({ api: ui, me, params: { id: 'et-3' }, go: (p) => opened.push(p), refresh() {} });
  const root = document.createElement('div');
  root.innerHTML = String(toText(view.body));
  document.body.appendChild(root);
  ok(root.querySelector('[data-clone-tpl]') && root.querySelector('[data-clone-tpl]').getAttribute('aria-label') === 'Clone', 'a Sales person sees the Clone icon on the template view');
  await view.mount(root);
  root.querySelector('[data-clone-tpl]').click();
  const name = document.querySelector('[data-clone-name]');
  const module = document.querySelector('[data-clone-module]');
  const options = [...module.options].map((o) => o.value);
  ok(name && name.value.startsWith('Copy of ') && same(options, ['lead', 'contact', 'account', 'opportunity', 'deal']), 'the Clone window asks for a name and any template module, including Deals');
  name.value = '   ';
  document.querySelector('#clone-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  ok(document.querySelector('[data-form-err]').textContent === 'Template Name is required.' && document.querySelector('#clone-form'), 'a blank name stays on the Clone window');
  name.value = 'Sam clients copy';
  const contactOpt = [...module.options].find((o) => o.value === 'contact');
  contactOpt.selected = true;
  if (!contactOpt.selected) contactOpt.setAttribute('selected', 'selected');
  document.querySelector('#clone-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((r) => setTimeout(r, 50));
  ok(opened.length === 1 && opened[0].startsWith('/crm/templates?saved='), 'saving Clone returns to the template list and shows the new template');
  ok(document.title === 'CRM Templates | CLA Portal Live Test' && !document.title.includes('Closing Locations'), 'after a clone the browser tab title is not the original template');
  const made = await ui.getCrmEmailTemplate(new URLSearchParams(opened[0].split('?')[1]).get('saved'));
  ok(made.name === 'Sam clients copy' && made.module === 'contact' && made.createdBy === 'u-sp' && made.subject === before.subject, 'the opened template is the Sales person\'s Clients copy');
  location.hash = '#' + opened[0];
  const list = await templatesPage({ api: ui, me, params: {}, go() {}, refresh() {} });
  const listRoot = document.createElement('div');
  listRoot.innerHTML = String(toText(list.body));
  document.body.appendChild(listRoot);
  await list.mount(listRoot);
  ok(listRoot.querySelector('[data-just-saved="1"]') && listRoot.querySelector('[data-just-saved="1"]').getAttribute('data-tpl-row') === made.id, 'the template list marks the template that was just saved');
  const copy = await templatesPage({ api: ui, me, params: { id: made.id }, go() {}, refresh() {} });
  const copyRoot = document.createElement('div');
  copyRoot.innerHTML = String(toText(copy.body));
  document.body.appendChild(copyRoot);
  await copy.mount(copyRoot);
  ok(document.title === 'Sam clients copy template | CLA Portal Live Test', 'opening the copy titles the tab with the copy, not the original');
  const originalStill = await ui.getCrmEmailTemplate('et-3');
  ok(originalStill.name === before.name && originalStill.module === 'lead' && originalStill.createdBy === before.createdBy, 'cloning from the window leaves the original template alone');

  document.body.innerHTML = '';
  await ui.signInDev('u-proc');
  const proMe = await ui.crmMe();
  const proView = await templatesPage({ api: ui, me: proMe, params: { id: 'et-3' }, go() {}, refresh() {} });
  const proRoot = document.createElement('div');
  proRoot.innerHTML = String(toText(proView.body));
  ok(!proRoot.querySelector('[data-clone-tpl]'), 'a Processor does not see Clone on the template view');
}

console.log(fail ? fail + ' failed' : 'crm template clone passed');
// Clone's success toast sets a 3s timer. Exit now so that timer cannot hold the test runner.
process.exit(fail ? 1 : 0);
