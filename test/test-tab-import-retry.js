/* Tab modules retry a failed import the same way route scripts do. No hosted project and no secrets. */
import { readFileSync } from 'node:fs';
import { render } from '../js/pages/deal.js?v=202612101900';
import { prefetchDealTab, useDealTabImport } from '../js/pages/deal-tab.js?v=202612101900';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };

globalThis.location = { hash: '#/deals/file-1/documents', search: '', pathname: '/' };
const user = { id: 'u-processor', role: 'Processor', firstName: 'Pat', lastName: 'Lee', isAdmin: true };
const deal = { id: 'file-1', fileNumber: 'MD-26-99001', street: '1 Main', city: 'Baltimore', state: 'MD', zip: '21201', myRole: '', myRoles: [] };
const api = { readFileShell: async () => deal, features: {} };
const docsMod = { render: async () => ({ title: 'Documents', body: 'Documents & Files' }) };
const instant = { sleep: async () => {}, waits: [0, 0] };

let calls = 0;
let slept = [];
const restoreDocs = useDealTabImport((spec) => {
  if (!String(spec).includes('dealdocs.js')) return import(spec);
  calls += 1;
  if (calls < 3) throw new Error('503');
  return docsMod;
}, {
  sleep: async (ms) => { slept.push(ms); },
  waits: [200, 600],
});

const view = await render({ api, user, params: { id: 'file-1', tab: 'documents', sub: '' }, refresh() {} });
ok(view && view.title === 'Documents' && calls === 3 && slept.join() === '200,600', 'landing on Documents succeeds after two 503s, with the same waits as route scripts');
restoreDocs();

calls = 0;
slept = [];
const restoreWarm = useDealTabImport((spec) => {
  if (!String(spec).includes('dealdocs.js')) return import(spec);
  calls += 1;
  if (calls <= 3) throw new Error('503');
  return docsMod;
}, instant);

const warm = prefetchDealTab('documents');
let warmErr = '';
try { await warm; } catch (err) { warmErr = err.message; }
ok(warmErr === '503' && calls === 3, 'a background warm gives up after three tries');
const again = await render({ api, user, params: { id: 'file-1', tab: 'documents', sub: '' }, refresh() {} });
ok(again && again.title === 'Documents' && calls === 4, 'the next real open retries after a failed warm and succeeds on the first new try');
restoreWarm();

const src = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const tab = src('../js/pages/deal-tab.js');
const app = src('../js/app.js');
const legacy = src('../js/pages/deal-buyer-legacy.js');
ok(tab.includes("const importTab = (spec) => importWithRetry(() => importSpec(spec), retryOpts)"), 'file tabs load through importWithRetry');
ok(app.includes("importWithRetry(() => import('./pages/crm-search.js") && app.includes("importWithRetry(() => import('./pages/crm-janine.js"), 'the CRM header modules load through importWithRetry');
ok(legacy.includes('await importWithRetry(() => import(') && app.includes("crm: () => loadRoute(") && app.includes("library: () => loadRoute("), 'the older file page retries its tab import; CRM and Library routes already use the route retry');

console.log(fail ? fail + ' failed' : 'tab import retry passed');
process.exit(fail ? 1 : 0);
