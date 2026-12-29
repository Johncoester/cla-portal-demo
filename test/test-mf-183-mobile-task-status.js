/* MF-183 (Matt Landsberg, Dec 27 2026): on a phone every role sees each task's status without scrolling sideways. Fake data only. */
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { UPDATE_TOPICS } from '../js/data/agent-portal.js';
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() }; };
globalThis.window = globalThis;
globalThis.location = { hash: '#/deals/deal-1', href: 'https://example.test/#/deals/deal-1', search: '', pathname: '/' };
globalThis.sessionStorage = mem(); globalThis.localStorage = mem();
globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
const { toText } = await import('../js/ui.js');
const { render } = await import('../js/pages/deal.js');
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const tcLogin = await api.adminCreateUser({ firstName: 'Tess', lastName: 'AgentTC', email: 'tess.agenttc@example.test', phone: '301-555-0177', role: 'Outside user', contactType: 'realtor' });
const tcContact = (await api.listContacts()).find((c) => c.profileId === tcLogin.id);
await api.addParticipant('deal-1', tcContact.id, 'Buyer Agent TC');
const OUTSIDE = [['u-buyer', 'Client-Buyer'], ['u-seller', 'Client-Seller'], ['u-bagent', 'Buyer Agent'], ['u-lagent', 'Listing Agent'], [tcLogin.id, 'Agent TC']];
const STAFF = [['u-proc', 'Processor'], ['u-preproc', 'Preprocessor'], ['u-tc', 'CLA TC'], ['u-sp', 'Sales Person'], ['u-team', 'Sales Team'], ['u-adam', 'Admin'], ['u-admin', 'Super admin']];
const page = async (id, tab = 'overview', deal = 'deal-1') => { await api.signInDev(id); const user = await api.getSession(); const v = await render({ api, user, params: { id: deal, tab }, refresh() {}, go() {} }); return toText(v.body); };

import { readFileSync } from 'node:fs';
const css = readFileSync(new URL('../css/portal.css', import.meta.url), 'utf8');
const at = css.indexOf('/* MF-183');
const block = at < 0 ? '' : css.slice(at, css.indexOf('\n}', at));
ok(block.includes('@media (max-width: 640px)'), 'the stacked layout is for phone widths only');
ok(/tr\[data-task-row\] > td:nth-child\(5\) \{ grid-column: 3; grid-row: 1;/.test(block), 'file tasks: status sits on the first line');
ok(/tr\[data-task\]\[data-group\] > td:nth-child\(7\)/.test(block) && /tr\[data-tc-task\] > td:nth-child\(4\)/.test(block), 'the Tasks board and coordinator dashboard are covered too');
for (const [id, role] of [...OUTSIDE, ...STAFF]) {
  const t = await page(id, 'tasks');
  ok(/<div class="file-tasks/.test(t) && t.includes('<div class="side-scroll"><table class="tbl striped"><thead><tr><th></th><th>Task</th><th>Assigned to</th><th>Due</th><th>Status</th><th></th>'), role + ': the task list has the layout the phone styles expect');
  const row = (t.match(/<tr[^>]*data-task-row[^>]*>[\s\S]*?<\/tr>/) || [''])[0];
  const cells = row.split(/<td[ >]/).slice(1);
  ok(cells.length === 6 && /class="pill/.test(cells[4]), role + ': the fifth cell is the status');
}
console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
