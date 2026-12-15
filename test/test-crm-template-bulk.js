/* JN-CRM-TEMPLATES-2. Checkboxes, move to an existing folder, and a permanent delete.
 * Fake data only. One hosted write uses .in('id', ids), not one call per template.
 * Run: node test/test-crm-template-bulk.js */
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { crmTemplatesSupabase } from '../js/data/supabase-crm-templates.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

const api = createMockAdapter({ storage: mem(), sessionStorage: mem(), features: { crm: true } });
await api.signInDev('u-admin');
const admin = await api.crmMe();
const before = await api.listCrmEmailTemplates();
const events = (await api.listCrmEmailFolders()).folders.find((f) => f.name === 'Events / Training');
const ids = before.map((t) => t.id);
const moved = await api.moveCrmEmailTemplates(ids, events.id);
ok(moved.moved.length === ids.length && moved.failed.length === 0, 'an admin moves every selected template in one call');
ok((await api.listCrmEmailTemplates()).every((t) => t.folderId === events.id), 'every template is in the folder that was picked');
const fileBefore = (await api.listCrmEmailTemplates()).find((t) => t.name === 'Closing Locations');
ok(fileBefore && fileBefore.attachments.length === 1, 'the flyer is still on the template before delete');
await api.setCrmTemplateFavorite(fileBefore.id, true);
const deleted = await api.deleteCrmEmailTemplates(ids);
ok(deleted.deleted.length === ids.length && deleted.failed.length === 0, 'an admin deletes every selected template');
let missing = '';
try { await api.getCrmEmailTemplate(fileBefore.id); } catch (e) { missing = e.message; }
ok(/not found/i.test(missing), 'a deleted template is gone, not retired');
ok((await api.listCrmEmailTemplates()).length === 0, 'the list no longer has the deleted templates');

await api.signInDev('u-sp');
const sales = await api.crmMe();
const made = await api.createCrmEmailTemplate({ module: 'lead', kind: 'html', name: 'Sam note', subject: 'Hello Sam', body: '<p>Hi</p>', folderId: events.id, status: 'active' });
await api.signInDev('u-admin');
const restored = await api.createCrmEmailTemplate({ module: 'contact', kind: 'html', name: 'Admin note', subject: 'Hello', body: '<p>Hi</p>', folderId: events.id, status: 'active' });
await api.signInDev('u-sp');
const partial = await api.deleteCrmEmailTemplates([made.id, restored.id, 'missing-template']);
ok(partial.deleted.length === 1 && partial.deleted[0].name === 'Sam note', 'a sales person deletes only the template they made');
ok(partial.failed.some((f) => f.name === 'Admin note' && /Admin/.test(f.reason)), 'the template they cannot change is named');
ok(partial.failed.some((f) => f.id === 'missing-template' && /not on your list/.test(f.reason)), 'a missing template is reported and does not stop the others');
ok((await api.listCrmEmailTemplates()).some((t) => t.id === restored.id), 'the other person\'s template is still in the list');
let salesMove = null;
try { await api.moveCrmEmailTemplates([restored.id], events.id); } catch (e) { salesMove = e; }
const afterMove = await api.moveCrmEmailTemplates([restored.id, made.id], events.id);
ok(afterMove.moved.length === 0 && afterMove.failed.some((f) => f.name === 'Admin note'), 'a move leaves a template this person cannot change');
ok(salesMove === null, 'a move that changes nothing does not throw');
let blank = '';
try { await api.moveCrmEmailTemplates([], events.id); } catch (e) { blank = e.message; }
ok(blank === 'Select at least one template.', 'a blank selection says to select a template');

await api.signInDev('u-proc');
let proc = '';
try { await api.deleteCrmEmailTemplates([restored.id]); } catch (e) { proc = e.message; }
ok(/Processor/.test(proc) && /read-only/.test(proc), 'a processor cannot delete templates');
let procMove = '';
try { await api.moveCrmEmailTemplates([restored.id], events.id); } catch (e) { procMove = e.message; }
ok(/Processor/.test(procMove), 'a processor cannot move templates');

const calls = [];
const JANINE = '55555555-5555-4555-8555-555555555555';
const OTHER = '66666666-6666-4666-8666-666666666666';
const FOLDER = '44444444-4444-4444-8444-444444444444';
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const tables = {
  crm_email_templates: [
    { id: A, name: 'Mine', module: 'lead', folder_id: FOLDER, personal_owner: null, subject: 'Hello', kind: 'html', body: '<p>Hi</p>', blocks: [], page_bg: '', status: 'active', retired_at: null, created_by: JANINE, created_at: '2026-11-03T15:00:00Z', modified_by: JANINE, modified_at: '2026-11-03T15:00:00Z' },
    { id: B, name: 'Theirs', module: 'contact', folder_id: FOLDER, personal_owner: null, subject: 'Hi', kind: 'html', body: '<p>Hi</p>', blocks: [], page_bg: '', status: 'active', retired_at: null, created_by: OTHER, created_at: '2026-11-03T15:00:00Z', modified_by: OTHER, modified_at: '2026-11-03T15:00:00Z' },
  ],
  crm_email_folders: [{ id: FOLDER, name: 'Monthly Campaigns' }],
  crm_email_favorites: [],
  crm_email_template_files: [],
  crm_attachments: [],
};
function from(table) {
  const q = { filters: [], op: 'select' };
  const match = (row) => q.filters.every((f) => (f.type === 'eq' ? row[f.col] === f.val : (f.val || []).includes(row[f.col])));
  const visible = () => (tables[table] || []).filter(match);
  const apiq = {
    select() { return apiq; },
    eq(col, val) { q.filters.push({ type: 'eq', col, val }); return apiq; },
    in(col, val) { q.filters.push({ type: 'in', col, val }); return apiq; },
    order() { return apiq; },
    update(row) { q.op = 'update'; q.patch = row; return apiq; },
    delete() { q.op = 'delete'; return apiq; },
    maybeSingle() { const list = visible(); return Promise.resolve({ data: list[0] ? { ...list[0] } : null, error: null }); },
    single() { const list = visible(); return Promise.resolve({ data: list[0] ? { ...list[0] } : null, error: list[0] ? null : { message: 'No row' } }); },
    then(res, rej) {
      if (q.op === 'update' || q.op === 'delete') {
        const ids = (q.filters.find((f) => f.type === 'in') || {}).val || [];
        calls.push({ table, op: q.op, ids: [...ids], eq: q.filters.filter((f) => f.type === 'eq').length });
        const hit = visible().filter((row) => row.created_by === JANINE);
        if (q.op === 'update') hit.forEach((row) => Object.assign(row, q.patch));
        if (q.op === 'delete') tables[table] = (tables[table] || []).filter((row) => !hit.includes(row));
        return Promise.resolve({ data: hit.map((row) => ({ ...row })), error: null }).then(res, rej);
      }
      return Promise.resolve({ data: visible().map((row) => ({ ...row })), error: null }).then(res, rej);
    },
  };
  return apiq;
}
const pass = (r) => { if (r && r.error) throw new Error(r.error.message); return r ? r.data : r; };
const who = { id: JANINE, role: 'Sales Person', isAdmin: false, email: 'sam.demo@example.test', firstName: 'Sam', lastName: 'Demo' };
const hosted = crmTemplatesSupabase({ sb: { from }, ok: pass, camel: (x) => x, me: async () => ({ ...who }), on() {}, one: async (q) => pass(await q.select('*').single()), self: { listCrmAssignees: async () => [{ id: JANINE, name: 'Sam Demo' }] } });
calls.length = 0;
const NEXT = '99999999-9999-4999-8999-999999999999';
const hostMove = await hosted.moveCrmEmailTemplates([A, B], NEXT);
ok(hostMove.moved.length === 1 && hostMove.moved[0].id === A, 'the hosted move changes only the template this person may edit');
ok(hostMove.failed.length === 1 && hostMove.failed[0].name === 'Theirs', 'the hosted move names the template that stayed');
ok(calls.filter((c) => c.op === 'update').length === 1 && calls.filter((c) => c.op === 'update')[0].ids.join() === [A, B].join() && calls.filter((c) => c.op === 'update')[0].eq === 0, 'the move is one update .in(id), not one update per template');
ok(tables.crm_email_templates.find((t) => t.id === A).folder_id === NEXT && tables.crm_email_templates.find((t) => t.id === B).folder_id === FOLDER, 'the other template was not rewritten');
calls.length = 0;
const hostDel = await hosted.deleteCrmEmailTemplates([A, B]);
ok(hostDel.deleted.length === 1 && hostDel.deleted[0].name === 'Mine', 'the hosted delete removes only the allowed template');
ok(hostDel.failed.length === 1 && hostDel.failed[0].name === 'Theirs', 'the hosted delete names the template that stayed');
ok(calls.filter((c) => c.op === 'delete').length === 1 && calls.filter((c) => c.op === 'delete')[0].ids.length === 2 && calls.every((c) => c.eq === 0), 'the delete is one delete .in(id), not one delete per template');
ok(!tables.crm_email_templates.some((t) => t.id === A) && tables.crm_email_templates.some((t) => t.id === B), 'one template is gone and the other remains');

const domPath = '/tmp/domtest/node_modules/linkedom/worker.js';
const { parseHTML } = await import(domPath);
const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
globalThis.location = { hash: '#/crm/templates', search: '' };
globalThis.confirm = () => false;
const { templatesPage } = await import('../js/pages/crm-templates.js');
const { toText } = await import('../js/ui.js');

async function show(userId) {
  await api.signInDev(userId);
  const me = await api.crmMe();
  document.body.innerHTML = '';
  location.hash = '#/crm/templates';
  const view = await templatesPage({ api, me, params: {}, go() {}, refresh });
  const root = document.createElement('div');
  root.innerHTML = String(toText(view.body));
  document.body.appendChild(root);
  view.mount(root);
  return root;
}
async function refresh() {
  const me = await api.crmMe();
  const view = await templatesPage({ api, me, params: {}, go() {}, refresh });
  const box = document.querySelector('[data-tpl-table]');
  if (!box) return;
  const next = document.createElement('div');
  next.innerHTML = String(toText(view.body));
  const old = document.body.querySelector('div');
  if (old) old.replaceWith(next);
  view.mount(next);
}

await api.signInDev('u-admin');
await api.createCrmEmailTemplate({ module: 'lead', kind: 'html', name: 'Second note', subject: 'Hello again', body: '<p>Hi</p>', folderId: events.id, status: 'active' });
const adminRoot = await show('u-admin');
const boxes = [...adminRoot.querySelectorAll('[data-bulk-row]')];
const all = adminRoot.querySelector('[data-bulk-page]');
ok(all && all.getAttribute('aria-label') === 'Select all templates' && boxes.length >= 1, 'each template row has a checkbox and the header selects all');
ok(adminRoot.querySelector('[data-bulk-bar]').hidden === true, 'the bulk actions stay hidden until a template is selected');
all.checked = true;
all.dispatchEvent(new window.Event('change', { bubbles: true }));
ok([...adminRoot.querySelectorAll('[data-bulk-row]')].every((b) => b.checked), 'select all checks every template in the list');
ok(adminRoot.querySelector('[data-bulk-count]').textContent.includes('selected') && adminRoot.querySelector('[data-bulk-bar]').hidden === false, 'the bar shows how many are selected');
adminRoot.querySelector('[data-tpl-move]').click();
await tick();
const moveForm = document.querySelector('#tpl-move-form');
ok(moveForm && moveForm.querySelector('[data-tpl-move-folder]') && !moveForm.querySelector('[data-sf-new]'), 'Move to Folder offers an existing folder and no new folder');
document.querySelector('[data-tpl-move-cancel]').click();
await tick();
ok(!document.querySelector('#tpl-move-form') && adminRoot.querySelector('[data-bulk-row]').checked, 'cancel leaves the selection as it was');
adminRoot.querySelector('[data-tpl-delete]').click();
await tick();
const warn = document.querySelector('[data-tpl-delete-warn]');
const warnText = warn ? warn.textContent : '';
ok(warnText.includes('permanently') && warnText.includes("can't be undone") && /Delete \d+ template/.test(warnText), 'delete asks with the count and says this can\'t be undone');
document.querySelector('[data-tpl-delete-cancel]').click();
await tick();
ok((await api.listCrmEmailTemplates()).some((t) => t.id === restored.id), 'cancel does not delete the templates');
adminRoot.querySelector('[data-tpl-delete]').click();
await tick();
document.querySelector('#tpl-del-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await tick();
await tick();
ok(!(await api.listCrmEmailTemplates()).some((t) => t.name === 'Admin note'), 'confirm deletes the selected templates for good');
ok(document.body.textContent.includes('deleted') || document.querySelector('[data-bulk-counts]'), 'the list is told the templates were deleted');

const procRoot = await show('u-proc');
ok(!procRoot.querySelector('[data-bulk-page]') && !procRoot.querySelector('[data-bulk-row]') && !procRoot.querySelector('[data-tpl-delete]'), 'a processor does not get the checkboxes or the delete button');

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('crm template bulk passed');
