/* Documents speed (Dec 3 2026, PORTAL-DOCS-PAGE-1): the Documents tab reads about 100 documents at a time, draws rows in small slices,
 * and the folder and overview numbers are count queries. Fake client and a local DOM only. No hosted project and no secrets.
 * Run: node tools/run-tests.mjs test/test-docs-page.js */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { readFileSync } from 'node:fs';

const { window, document } = parseHTML('<!doctype html><html><body><div id="app"></div></body></html>');
globalThis.window = window; globalThis.document = document; globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
const location = { hash: '#/deals/f1/documents', search: '', pathname: '/', href: 'http://localhost/' };
window.location = location; globalThis.location = location;

let fail = 0;
const check = (cond, msg) => { if (cond) console.log('ok', msg); else { fail += 1; console.log('FAIL', msg); } };
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));

const { createSupabaseAdapter } = await import('../js/data/supabase-adapter.js');
const docsPage = await import('../js/pages/dealdocs.js');
const { toText } = await import('../js/ui.js');

// ---------------- adapter: one page, only list columns, counts as count queries ----------------
const A = '11111111-1111-4111-8111-111111111111'; const B = '22222222-2222-4222-8222-222222222222';
function makeClient(state) {
  const query = (table) => {
    const q = { table, ops: [] };
    const rec = (name) => (...args) => { q.ops.push([name, ...args]); return q; };
    Object.assign(q, { select: rec('select'), eq: rec('eq'), is: rec('is'), or: rec('or'), order: rec('order'), range: rec('range'), limit: rec('limit'), in: rec('in'),
      async single() { return { data: null, error: { message: 'none' } }; }, async maybeSingle() { return { data: null, error: null }; },
      then(res, rej) {
        state.queries.push({ table, who: state.who, ops: q.ops });
        const sel = q.ops.find((o) => o[0] === 'select') || [];
        const head = sel[2] && sel[2].head;
        const all = state.docs;
        if (table !== 'documents') return Promise.resolve({ data: [], error: null }).then(res, rej);
        if (head) return Promise.resolve({ data: null, count: all.length, error: null }).then(res, rej);
        const r = q.ops.find((o) => o[0] === 'range'); const rows = r ? all.slice(r[1], r[2] + 1) : all;
        return Promise.resolve({ data: rows, count: sel[2] && sel[2].count ? all.length : undefined, error: null }).then(res, rej);
      } });
    return q;
  };
  return {
    auth: { onAuthStateChange(fn) { state.cb = fn; }, async getUser() { return { data: { user: { id: state.who } } }; }, async signOut() { return { error: null }; } },
    from: query,
    async rpc(name) { if (name === 'my_profile') return { data: { id: state.who, role: 'Processor', is_demo: false }, error: null }; if (name === 'demo_view_status') return { data: { active: false }, error: null }; return { data: [], error: null }; },
    channel() { return { on() { return this; }, subscribe() { return this; } }; }, removeChannel() {}, functions: {},
  };
}
{
  const docs = Array.from({ length: 250 }, (_, i) => ({ id: 'd' + i, deal_id: 'f1', name: 'doc' + i + '.pdf', created_at: new Date(Date.UTC(2026, 0, 1) + (250 - i) * 60000).toISOString(), folder_id: i % 10 ? null : 'fo1', uploaded_by: i % 2 ? A : B }));
  const state = { who: A, queries: [], docs };
  globalThis.__fakeSB = makeClient(state);
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  state.cb('INITIAL_SESSION', { user: { id: A } });
  const nav = await api.beginNavigation({ dealId: 'f1', tab: 'tasks' }); await nav.hr;
  const w0 = api.writeSerial();
  const pg = await api.listDocumentsPage('f1', { offset: 100, limit: 100, from: 'received', userId: A });
  const q = state.queries.filter((x) => x.table === 'documents').pop();
  const sel = q.ops.find((o) => o[0] === 'select');
  check(pg.rows.length === 100 && pg.total === 250 && pg.rows[0].id === 'd100', 'one page of 100 with the total for the same filter');
  check(!/\*|title_doc_kind|final_policy|policy_side|title_generated/.test(sel[1]) && /storage_path/.test(sel[1]) && /email_attachment_key/.test(sel[1]) && sel[2] && sel[2].count === 'exact', 'only the list columns, with an exact count');
  check(q.ops.some((o) => o[0] === 'range' && o[1] === 100 && o[2] === 199) && q.ops.some((o) => o[0] === 'order' && o[1] === 'created_at' && o[2].ascending === false) && q.ops.some((o) => o[0] === 'order' && o[1] === 'id'), 'newest first, id breaks ties, rows 100 to 199');
  check(q.ops.some((o) => o[0] === 'or' && o[1] === 'uploaded_by.is.null,uploaded_by.neq.' + A), 'Received = uploaded by anyone else or not recorded');
  await api.listDocumentsPage('f1', { from: 'sent', userId: A });
  check(state.queries.filter((x) => x.table === 'documents').pop().ops.some((o) => o[0] === 'eq' && o[1] === 'uploaded_by' && o[2] === A), 'Sent = uploaded by this person');
  const n0 = state.queries.length;
  await api.listDocumentsPage('f1', { from: 'sent', userId: "x) or (1=1" });
  const bad = state.queries.slice(n0).find((x) => x.table === 'documents');
  check(bad && !bad.ops.some((o) => o[0] === 'or' || (o[0] === 'eq' && o[1] === 'uploaded_by')), 'an id that is not a uuid never goes into a filter (the whole list is read)');
  const n = await api.readDocumentCount('f1', '');
  const cq = state.queries.filter((x) => x.table === 'documents').pop();
  check(n === 250 && cq.ops.find((o) => o[0] === 'select')[2].head === true && cq.ops.some((o) => o[0] === 'is' && o[1] === 'folder_id' && o[2] === null), 'Unfiled is a head count query on folder_id is null');
  check(api.writeSerial() === w0, 'page and count reads are reads (the carried file reads stay)');
  const before = state.queries.filter((x) => x.table === 'documents').length;
  await api.listDocumentsPage('f1', { offset: 100, limit: 100, from: 'received', userId: A });
  check(state.queries.filter((x) => x.table === 'documents').length === before, 'the same page is reused within the page (carry rules)');
  state.who = B; state.cb('SIGNED_IN', { user: { id: B } });
  await api.beginNavigation({ dealId: 'f1', tab: 'tasks' });
  await api.listDocumentsPage('f1', { offset: 100, limit: 100, from: 'received', userId: B });
  const lastB = state.queries.filter((x) => x.table === 'documents').pop();
  check(lastB.who === B, 'another person reads it again (never the first person\'s rows)');
}

// ---------------- page: first rows with the page, the rest in slices, Show more, search reads the rest ----------------
const ME = 'u-me';
function pageApi(n, { folders = null } = {}) {
  const all = Array.from({ length: n }, (_, i) => ({ id: 'd' + i, dealId: 'f1', name: (i === 237 ? 'needle' : 'doc' + i) + '.pdf', createdAt: new Date(Date.UTC(2026, 0, 1) + (n - i) * 60000).toISOString(), folderId: i % 10 ? null : 'fo1', uploadedBy: i % 2 ? ME : 'u-other', visibility: 'all', description: '' }));
  const calls = [];
  return { calls, all, api: {
    mode: 'supabase',
    async listDocumentsPage(dealId, o) { calls.push(o); const rows = all.filter((d) => o.from === 'sent' ? d.uploadedBy === o.userId : o.from === 'received' ? d.uploadedBy !== o.userId : true);
      return { rows: rows.slice(o.offset, o.offset + o.limit), total: rows.length, offset: o.offset, limit: o.limit, from: o.from }; },
    async listDocuments() { calls.push('full'); return all.slice(0, 3); },
    async readDocumentCount() { return n; },
    async listDealFolders() { return folders || [{ id: 'fo1', name: 'Title', scope: 'deal', count: Math.ceil(n / 10) }, { id: '', name: 'Unfiled', virtual: true, count: n - Math.ceil(n / 10) }]; },
    async listSignatureRequests() { return []; }, async listEntityDocRequests() { return []; },
    async getDocumentContent() { return null; },
  } };
}
const user = { id: ME, role: 'Processor', isAdmin: false };
const deal = { id: 'f1', participants: [{ id: 'p1', role: 'Client-Buyer', name: 'B' }] };
async function show(api, hash) {
  location.hash = hash;
  const view = await docsPage.render({ api, user, deal, refresh() {} });
  const root = document.createElement('div'); root.innerHTML = toText(view.body); document.body.appendChild(root);
  const drawnAtFirst = root.querySelectorAll('tr[data-doc-item]').length;
  view.mount(root);
  return { root, drawnAtFirst, rows: () => root.querySelectorAll('tr[data-doc-item]').length };
}
{
  const { api, calls } = pageApi(250);
  const v = await show(api, '#/deals/f1/documents');
  check(calls.length === 1 && calls[0].offset === 0 && calls[0].limit === 100 && calls[0].from === 'all' && !calls.includes('full'), 'All files reads one page of 100, not every document');
  check(v.drawnAtFirst === docsPage.DOC_FIRST_DRAW, 'the page shows with its first ' + docsPage.DOC_FIRST_DRAW + ' rows');
  await wait(60);
  check(v.rows() === 100, 'the rest of the first page is drawn right after (' + v.rows() + ')');
  const ids = [...v.root.querySelectorAll('tr[data-doc-item]')].map((r) => r.getAttribute('data-doc-item'));
  check(ids[0] === 'd0' && ids[99] === 'd99', 'newest first, in order');
  const more = v.root.querySelector('[data-doc-more-btn]');
  check(more && /100 of 250/.test(more.textContent), 'Show more says how many of how many are shown');
  more.dispatchEvent(new window.Event('click'));
  await wait(60);
  check(v.rows() === 200 && calls[1].offset === 100 && calls[1].limit === 100, 'Show more reads and draws the next 100');
  const search = v.root.querySelector('[data-doc-search]');
  search.value = 'needle'; search.dispatchEvent(new window.Event('input'));
  await wait(80);
  check(calls.length === 3 && calls[2].offset === 200, 'a search first reads the rest of the list');
  const visible = [...v.root.querySelectorAll('tr[data-doc-item]')].filter((r) => !r.hidden).map((r) => r.getAttribute('data-doc-item'));
  check(v.rows() === 250 && visible.length === 1 && visible[0] === 'd237', 'and finds a document that was not read yet');
  check(v.root.querySelector('[data-doc-more]').hidden === true, 'Show more goes away once every document is read');
  v.root.remove();
}
{
  const { api, calls } = pageApi(40);
  location.hash = '#/deals/f1/documents?t=sent';
  const v = await show(api, '#/deals/f1/documents?t=sent');
  await wait(30);
  check(calls[0].from === 'sent' && calls[0].userId === ME && v.rows() === 20, 'Sent reads only this person\'s uploads');
  check(!v.root.querySelector('[data-doc-more]'), 'no Show more when everything fits');
  v.root.remove();
}
{
  const { api, calls } = pageApi(250);
  const v = await show(api, '#/deals/f1/documents?t=folders');
  check(calls.includes('full'), 'the Folders tab still reads its list as before');
  const cells = [...v.root.querySelectorAll('[data-folder-count]')].map((c) => c.getAttribute('data-folder-count') + '=' + c.textContent);
  check(cells.includes('fo1=25') && cells.includes('unfiled=225'), 'folder numbers are the server counts, not the rows read (' + cells.join(',') + ')');
  v.root.remove();
}
{
  const { api } = pageApi(30); let names = 0; let counted = 0;
  const lf = api.listDealFolders; api.listDealFolders = async (...a) => { counted += 1; return lf(...a); };
  api.listDealFolderNames = async () => { names += 1; return [{ id: 'fo1', name: 'Title', scope: 'deal' }]; };
  const v = await show(api, '#/deals/f1/documents'); await wait(30);
  check(names === 1 && counted === 0 && v.root.querySelector('tr[data-doc-item]'), 'All files reads the folder names only (the numbers are shown on Folders)');
  v.root.remove();
  const f = await show(api, '#/deals/f1/documents?t=folders');
  check(counted === 1, 'the Folders tab reads the folders with their numbers');
  f.root.remove();
}
check(docsPage.docSliceDone(0, 19, 20) === false && docsPage.docSliceDone(0, 20, 20) === true, 'a drawing slice stops at its time budget');
const src = readFileSync(new URL('../js/pages/dealdocs.js', import.meta.url), 'utf8');
check(/docSliceDone\(t0, performance\.now\(\), 20\)/.test(src) && /await nextTask\(\)/.test(src), 'rows are added in slices of about 20 ms with a browser turn in between');
const ov = readFileSync(new URL('../js/data/supabase-order-overview.js', import.meta.url), 'utf8');
check(/api\.readDocumentCount\(dealId\)/.test(ov), 'the file overview asks for the document count, not every row');

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('all passed');
