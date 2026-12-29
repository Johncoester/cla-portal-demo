/* MF-182 (Matt Landsberg, Dec 27 2026): Ask for an update is hidden for now for buyers, sellers, agents and agents' TCs; staff unchanged. Fake data only. */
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

for (const [id, role] of OUTSIDE) {
  await api.signInDev(id);
  await api.requestUpdate('deal-1', { topic: UPDATE_TOPICS[0], note: 'kept' });
  const t = await page(id);
  ok(t.length > 500, role + ': the overview still draws');
  ok(!/data-co-ask|data-request-update|Ask for an update|Your update requests/.test(t), role + ': no Ask for an update');
  ok((await api.listUpdateRequests('deal-1')).some((r) => r.note === 'kept'), role + ': an earlier request is kept, not deleted');
}
for (const [id, role] of STAFF) {
  const t = await page(id);
  ok(t.length > 500 && !/data-co-ask|data-request-update/.test(t), role + ': overview draws as before');
  if (['Processor', 'Admin', 'Super admin'].includes(role)) ok(t.includes('Update requests from agents and clients') && t.includes('data-answer='), role + ': staff still see and can answer update requests');
}
console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
