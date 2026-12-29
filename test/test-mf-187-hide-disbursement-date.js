/* MF-187 (Matt Landsberg, Dec 27 2026): the disbursement date is hidden from buyers, sellers, agents and agents' TCs; CLA staff keep it. Fake data only. */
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
const { fileDatesHtml, fileDateCanEdit, showsDisbursementDate } = await import('../js/pages/file-dates.js');
const header = async (id) => { await api.signInDev(id); const user = await api.getSession(); const deal = await api.getDeal('deal-1'); return toText(fileDatesHtml(deal, { canEdit: fileDateCanEdit(user), showDisbursement: showsDisbursementDate(user, deal) })); };
for (const [id, role] of OUTSIDE) {
  const h = await header(id);
  ok(h.includes('Settlement date') && !/disbursement/i.test(h), role + ': header keeps the settlement date only');
  ok(!/disbursement/i.test(await page(id)), role + ': no disbursement date on the overview');
}
for (const [id, role] of STAFF) {
  ok((await header(id)).includes('Disbursement date'), role + ': header keeps the disbursement date');
  if (role !== 'CLA TC') ok((await page(id)).includes('data-disbursement='), role + ': overview keeps the disbursement date');
}
ok(readFileSync(new URL('../js/app.js', import.meta.url), 'utf8').includes('showDisbursement: showsDisbursementDate(user, deal)'), 'the file header uses the rule');
console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
