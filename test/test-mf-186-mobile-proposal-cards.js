/* MF-186 (Matt Landsberg, Dec 27 2026): on a phone, buyers and sellers see proposed closing times as cards. Fake data only. */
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
const at = css.indexOf('/* MF-186');
const block = at < 0 ? '' : css.slice(at, css.indexOf('\n}', at));
ok(block.includes('@media (max-width: 640px)'), 'cards are for phone widths only');
const rules = block.split('\n').filter((l) => l.includes('{') && !l.includes('@media'));
ok(rules.length > 5 && rules.every((l) => l.trim().startsWith('[data-client-tab="closing"] #proposals')), 'only the buyer and seller closing page is restyled');
for (const [id, role] of [...OUTSIDE, ...STAFF]) {
  await api.signInDev(id);
  const client = role.startsWith('Client');
  if (client) await api.proposeClosing('deal-1', { at: '2027-03-02T13:00', location: 'Remote (online)', note: 'Afternoon' });
  const t = await page(id, 'closing');
  ok(t.includes('data-client-tab="closing"') === client, role + (client ? ': gets the card layout' : ': keeps the table'));
  if (client) {
    const row = (t.match(/<tr data-proposal[^>]*>[\s\S]*?<\/tr>/) || [''])[0];
    const cells = row.split(/<td[ >]/).slice(1);
    ok(cells.length === 5 && cells[0].includes('<strong>') && cells[1].startsWith('data-proposal-place') && /class="pill/.test(cells[4]), role + ': the cells are in the order the card styles expect');
  }
}
console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
