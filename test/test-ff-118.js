/* FF-118 (Francis Santos, Gmail 1a22e47e2280ae10, Nov 30 2026 4:06 PM ET,
 * confirmed 1a22e6b74a570a23, 4:45 PM ET). Tracker row 521.
 * Edit contact can change the same person from the agent into that side's coordinator.
 * Their own current row is not counted as a different person. A different contact who is
 * already the agent, including the same email, is still refused.
 * Fake data only. Run: node test/test-ff-118.js
 * Rule 5: Parties titles expect Listing Agent Transaction Coordinator because FF-119
 * confirmed those words. The people and the stored roles in this test are unchanged. */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';

const { window, document } = parseHTML('<!doctype html><html><body><div id="app"></div></body></html>');
globalThis.window = window;
globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement;
globalThis.Node = window.Node;
globalThis.Event = window.Event;
globalThis.location = { hash: '#/deals/deal-1/contacts', pathname: '/', search: '' };
const optionVal = (o) => (o && (o.getAttribute('value') ?? o.value)) || '';
const proto = window.HTMLSelectElement && window.HTMLSelectElement.prototype;
if (proto) Object.defineProperty(proto, 'value', {
  get() {
    const opts = [...this.options || []];
    const o = opts.find((x) => x.hasAttribute('selected') || x.selected) || opts[0];
    return optionVal(o);
  },
  set(v) {
    const want = String(v);
    for (const o of [...this.options || []]) {
      if (optionVal(o) === want) o.setAttribute('selected', '');
      else o.removeAttribute('selected');
    }
  },
});
class MiniFormData {
  constructor(form) {
    this.map = new Map();
    if (!form) return;
    form.querySelectorAll('input, select, textarea').forEach((el) => {
      if (!el.name || el.type === 'file' || el.disabled) return;
      this.map.set(el.name, el.value == null ? '' : String(el.value));
    });
  }
  entries() { return this.map.entries(); }
}
globalThis.FormData = MiniFormData;
if (window) window.FormData = MiniFormData;

const { createMockAdapter } = await import('../js/data/mock-adapter.js');
const { toText } = await import('../js/ui.js');
const { AGENT_TC_TYPE } = await import('../js/data/constants.js');
const { LISTING_AGENT_TC, BUYER_AGENT_TC } = await import('../js/data/agent-tc.js');
const {
  agentRoleForAssignedTc, replaceOwnAgentWithTc, rowsReplacedByTcEdit, selfTcReplacingOwnRow,
} = await import('../js/data/tc-assigned.js');
const { render } = await import('../js/pages/dealcontacts.js');
const { buildOrderOverview } = await import('../js/data/order-overview.js');
const { partyRows, staffRoleTitle } = await import('../js/pages/deal.js');

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const toastText = () => (document.getElementById('toasts') && document.getElementById('toasts').textContent) || '';
const clearToasts = () => { const box = document.getElementById('toasts'); if (box) box.textContent = ''; };
const ev = (name) => new window.Event(name, { bubbles: true, cancelable: true });
const listingMsg = 'This person is already the Listing Agent on this order. A transaction coordinator must be a different person.';
const buyerMsg = 'This person is already the Buyer Agent on this order. A transaction coordinator must be a different person.';

const agents = [
  { contactId: 'c-bagent', email: 'bianca.buyeragent@example.test', role: 'Buyer Agent' },
  { contactId: 'c-lagent', email: 'larry.listingagent@example.test', role: 'Listing Agent' },
];
ok(agentRoleForAssignedTc(LISTING_AGENT_TC) === 'Listing Agent' && agentRoleForAssignedTc(BUYER_AGENT_TC) === 'Buyer Agent' && agentRoleForAssignedTc('Lender') === '', 'each coordinator side names its agent');
ok(selfTcReplacingOwnRow({ contactId: 'c-lagent', email: 'larry.listingagent@example.test' }, agents, [LISTING_AGENT_TC], 'c-lagent') === '', 'editing the listing agent does not count that person\'s own row');
ok(selfTcReplacingOwnRow({ contactId: 'c-bagent', email: '' }, agents, [BUYER_AGENT_TC], 'c-bagent') === '', 'editing the buyer\'s agent does not count that person\'s own row');
ok(selfTcReplacingOwnRow({ contactId: 'c-other', email: 'larry.listingagent@example.test' }, agents, [LISTING_AGENT_TC], 'c-other') === listingMsg, 'a different contact with the listing agent email is still refused');
ok(selfTcReplacingOwnRow({ contactId: 'c-other', email: 'bianca.buyeragent@example.test' }, agents, [BUYER_AGENT_TC], 'c-other') === buyerMsg, 'a different contact with the buyer agent email is still refused');
ok(selfTcReplacingOwnRow({ contactId: 'c-riley', email: 'riley.ff118@example.test' }, agents, [LISTING_AGENT_TC], 'c-riley') === '', 'a different person is still allowed');
const ownRows = [
  { id: 'dp-l', contactId: 'c-lagent', role: 'Listing Agent' },
  { id: 'dp-s', contactId: 'c-lagent', role: 'Client-Seller' },
  { id: 'dp-b', contactId: 'c-bagent', role: 'Buyer Agent' },
];
ok(rowsReplacedByTcEdit(ownRows, 'c-lagent', LISTING_AGENT_TC, 'Listing Agent').map((p) => p.id).join() === 'dp-l', 'the listing agent row is the one replaced on the listing side');
ok(rowsReplacedByTcEdit(ownRows, 'c-lagent', BUYER_AGENT_TC, 'Listing Agent').map((p) => p.id).join() === 'dp-l', 'opening the listing agent row replaces it even when Assigned to is the buyer side');
ok(rowsReplacedByTcEdit(ownRows, 'c-lagent', LISTING_AGENT_TC, 'Client-Seller').map((p) => p.id).join() === 'dp-l', 'a seller row stays; the listing agent row on that side is still replaced');
ok(rowsReplacedByTcEdit(ownRows, 'c-bagent', BUYER_AGENT_TC, 'Buyer Agent').map((p) => p.id).join() === 'dp-b', 'the buyer agent row is the one replaced on the buyer side');

const calls = [];
const stub = {
  async removeParticipant(dealId, id) { calls.push('remove:' + id); },
  async addParticipant(dealId, contactId, role) {
    calls.push('add:' + role);
    if (role === LISTING_AGENT_TC) throw new Error('Could not save the coordinator. Nothing else was changed.');
  },
};
let threw = '';
try { await replaceOwnAgentWithTc(stub, 'd', 'c-lagent', LISTING_AGENT_TC, ownRows, 'Listing Agent'); }
catch (e) { threw = e.message; }
ok(/Could not save the coordinator/.test(threw) && calls.join(',') === 'remove:dp-l,add:Listing Agent TC,add:Listing Agent', 'a failed save puts the agent row back');

const read = (rel) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
const linkSql = read('supabase/migrations/20261127990000_tc_assign_agents.sql');
const placeSql = read('supabase/migrations/20261125250000_agent_tc_on_file.sql');
const emailSql = read('supabase/migrations/20261131460000_mf094_added_to_order_email.sql');
const selfSql = read('supabase/migrations/20261125340000_tc_self_block.sql');
const placeFn = placeSql.slice(placeSql.indexOf('function private.place_agent_tcs_row'), placeSql.indexOf('drop trigger if exists agent_tc_place_on_agent'));
ok(/pg_trigger_depth\(\) > 1/.test(linkSql) && /function private\.place_agent_tcs_row/.test(placeSql) && !/pg_trigger_depth/.test(placeFn), 'placing a linked coordinator is unchanged, and the depth check still only stops a link from chaining');
ok(/pg_trigger_depth\(\) > 1/.test(emailSql), 'the added-to-order email still skips a nested place (row 518 is not changed here)');
ok(/agent\.id is distinct from new\.id/.test(selfSql) && /before insert/i.test(selfSql), 'the database still refuses a new coordinator row while a different agent row is the same person');

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-proc');
const freshDeal = async () => {
  const deal = await api.createDeal({ street: '97532 Edit Lane', city: 'Rockville', state: 'MD', zip: '20850', openDate: '2026-11-30', transactionType: 'Purchase', processorId: 'u-proc' });
  await api.addParticipant(deal.id, 'c-bagent', 'Buyer Agent');
  await api.addParticipant(deal.id, 'c-lagent', 'Listing Agent');
  return api.getDeal(deal.id);
};
const rolesOf = async (dealId, contactId) => (await api.getDeal(dealId)).participants.filter((p) => p.contactId === contactId && !p.removed).map((p) => p.role);

let blocked = '';
try { await api.addParticipant((await freshDeal()).id, 'c-lagent', LISTING_AGENT_TC); }
catch (e) { blocked = e.message; }
ok(/already the Listing Agent/.test(blocked), 'adding the listing agent again as the listing coordinator is still refused');

const deal = await freshDeal();
globalThis.location.hash = `#/deals/${deal.id}/contacts`;
const session = await api.getSession();
const user = session.user || session;
const paint = async (id) => {
  const d = await api.getDeal(id);
  const v = await render({ api, user, deal: d, refresh() {} });
  const app = document.getElementById('app');
  app.innerHTML = toText(v.body);
  v.mount(app);
  return { app, deal: d };
};
const modalEl = () => document.getElementById('modal');
const setSelect = async (m, sel, value) => {
  sel.value = value;
  sel.dispatchEvent(ev('change'));
  await wait(20);
};

let view = await paint(deal.id);
const larry = view.deal.participants.find((p) => p.contactId === 'c-lagent' && p.role === 'Listing Agent');
ok(!!larry, 'the file starts with Larry as the listing agent');
view.app.querySelector(`[data-edit="${larry.id}"]`).click();
await wait(30);
let m = modalEl();
ok(m && m.querySelector('#ecf'), 'Edit contact opened');
const typeSel = m.querySelector('[name=contactType]');
const assignedWrap = () => m.querySelector('[data-tc-assigned]');
ok(assignedWrap().hidden, 'Assigned to stays hidden until the contact type is Transaction coordinator');
await setSelect(m, typeSel, AGENT_TC_TYPE);
ok(!assignedWrap().hidden, 'Assigned to appears for Transaction coordinator');
m.querySelector('[name=lastName]').value = 'Listing-Agent-Kept';
clearToasts();
m.querySelector('#ecf').dispatchEvent(ev('submit'));
await wait(40);
ok(/Choose whether they are the Buyer's Agent TC or the Listing Agent TC/.test(toastText()), 'leaving Assigned to on Select... is refused in plain words');
ok(modalEl() && modalEl().querySelector('[name=lastName]').value === 'Listing-Agent-Kept', 'a refused save keeps what was typed');
ok((await rolesOf(deal.id, 'c-lagent')).includes('Listing Agent') && !(await rolesOf(deal.id, 'c-lagent')).includes(LISTING_AGENT_TC), 'a refused save leaves them as the listing agent');
await setSelect(m, m.querySelector('[data-tc-assigned-sel]'), LISTING_AGENT_TC);
clearToasts();
m.querySelector('#ecf').dispatchEvent(ev('submit'));
await wait(80);
ok(/Contact saved/.test(toastText()) && !/already the Listing Agent/.test(toastText()), 'saving the same person as Listing Agent TC succeeds');
ok(!(await rolesOf(deal.id, 'c-lagent')).includes('Listing Agent') && (await rolesOf(deal.id, 'c-lagent')).join() === LISTING_AGENT_TC, 'Larry\'s role on the file is Listing Agent TC and the listing agent row is gone');
const savedLarry = (await api.getDeal(deal.id)).participants.find((p) => p.contactId === 'c-lagent');
ok(savedLarry && savedLarry.contact.contactType === AGENT_TC_TYPE && savedLarry.contact.lastName === 'Listing-Agent-Kept', 'the contact type is Transaction coordinator and the name they typed was saved');

const staffDeal = await api.getDeal(deal.id);
const ov = buildOrderOverview({ deal: staffDeal, me: user, tasks: [], documents: [], threads: [], activity: [] });
const rows = partyRows(staffDeal, ov, true);
const listingRows = rows.filter((r) => staffRoleTitle(r) === 'Listing Agent');
const tcRows = rows.filter((r) => staffRoleTitle(r) === 'Listing Agent Transaction Coordinator');
ok(listingRows.some((r) => r.name === 'Not specified' && !r.contactId) && !listingRows.some((r) => r.contactId === 'c-lagent'), 'Parties shows the listing agent spot empty');
ok(tcRows.some((r) => r.contactId === 'c-lagent' && /Larry/.test(r.name)), 'Parties shows Larry as the Listing Agent Transaction Coordinator');

await api.signInDev('u-lagent');
const asLarry = await api.getDeal(deal.id);
ok(asLarry && asLarry.id === deal.id, 'Larry can still open the file after the role change');
ok(!(asLarry.myRoles || []).includes('Listing Agent') && asLarry.myRole !== 'Listing Agent', 'he is not the listing agent on this file');
ok(!asLarry.participants.some((p) => p.contactId === 'c-lagent' && p.role === 'Listing Agent'), 'his own row is not the listing agent');

await api.signInDev('u-proc');
const riley = await api.createContact({ firstName: 'Riley', lastName: 'Real-Agent', email: 'riley.ff118@example.test', phone: '301-555-0177', company: 'Oak Street Realty (fake)', contactType: 'realtor' });
await api.addParticipant(deal.id, riley.id, 'Listing Agent');
ok((await rolesOf(deal.id, 'c-lagent')).join() === LISTING_AGENT_TC && (await rolesOf(deal.id, riley.id)).join() === 'Listing Agent', 'adding the real listing agent does not duplicate Larry or remove him');
ok((await api.listAgentTcs(riley.id)).some((r) => r.contactId === 'c-lagent'), 'the real listing agent is linked to the coordinator already on the file');
const afterAgent = await api.getDeal(deal.id);
const ov2 = buildOrderOverview({ deal: afterAgent, me: user, tasks: [], documents: [], threads: [], activity: [] });
const rows2 = partyRows(afterAgent, ov2, true);
ok(rows2.some((r) => staffRoleTitle(r) === 'Listing Agent' && r.contactId === riley.id) && rows2.some((r) => staffRoleTitle(r) === 'Listing Agent Transaction Coordinator' && r.contactId === 'c-lagent'), 'Parties shows the real listing agent and Larry as that side\'s coordinator');
await api.signInDev('u-lagent');
const asTc = await api.getDeal(deal.id);
ok(asTc.myRoleLabel === 'Transaction Coordinator' && (asTc.myRoles || []).includes('Listing Agent'), 'once the real agent is on the file, Larry opens it as that agent\'s transaction coordinator');
ok(!asTc.participants.some((p) => p.contactId === 'c-lagent' && p.role === 'Listing Agent'), 'portal access does not put Larry back in the listing agent spot');

await api.signInDev('u-proc');
view = await paint(deal.id);
const bianca = view.deal.participants.find((p) => p.contactId === 'c-bagent' && p.role === 'Buyer Agent');
view.app.querySelector(`[data-edit="${bianca.id}"]`).click();
await wait(30);
m = modalEl();
await setSelect(m, m.querySelector('[name=contactType]'), AGENT_TC_TYPE);
await setSelect(m, m.querySelector('[data-tc-assigned-sel]'), BUYER_AGENT_TC);
clearToasts();
m.querySelector('#ecf').dispatchEvent(ev('submit'));
await wait(80);
ok(/Contact saved/.test(toastText()), 'editing the buyer\'s agent to Buyer\'s Agent TC succeeds');
ok(!(await rolesOf(deal.id, 'c-bagent')).includes('Buyer Agent') && (await rolesOf(deal.id, 'c-bagent')).includes(BUYER_AGENT_TC), 'Bianca\'s role is Buyer Agent TC and the buyer agent row is gone');

const cross = await freshDeal();
await replaceOwnAgentWithTc(api, cross.id, 'c-lagent', BUYER_AGENT_TC, (await api.getDeal(cross.id)).participants.filter((p) => p.contactId === 'c-lagent'), 'Listing Agent');
ok(!(await rolesOf(cross.id, 'c-lagent')).includes('Listing Agent') && (await rolesOf(cross.id, 'c-lagent')).includes(BUYER_AGENT_TC), 'a listing agent can be corrected to the buyer\'s coordinator');
ok((await rolesOf(cross.id, 'c-bagent')).includes('Buyer Agent'), 'the real buyer\'s agent stays');
ok((await api.listAgentTcs('c-bagent')).some((r) => r.contactId === 'c-lagent'), 'he is linked to the buyer\'s agent, not to himself');

const both = await freshDeal();
await api.addParticipant(both.id, 'c-lena', 'Listing Agent');
await replaceOwnAgentWithTc(api, both.id, 'c-lagent', LISTING_AGENT_TC, (await api.getDeal(both.id)).participants.filter((p) => p.contactId === 'c-lagent'), 'Listing Agent');
ok((await rolesOf(both.id, 'c-lena')).includes('Listing Agent') && (await rolesOf(both.id, 'c-lagent')).join() === LISTING_AGENT_TC, 'another listing agent stays when this person is moved to coordinator');

const seller = await freshDeal();
await api.addParticipant(seller.id, 'c-lagent', 'Client-Seller');
await replaceOwnAgentWithTc(api, seller.id, 'c-lagent', LISTING_AGENT_TC, (await api.getDeal(seller.id)).participants.filter((p) => p.contactId === 'c-lagent'), 'Listing Agent');
const sellerRoles = await rolesOf(seller.id, 'c-lagent');
ok(sellerRoles.includes('Client-Seller') && sellerRoles.includes(LISTING_AGENT_TC) && !sellerRoles.includes('Listing Agent'), 'a seller row stays when the listing agent role is the one replaced');

const blockDeal = await freshDeal();
globalThis.location.hash = `#/deals/${blockDeal.id}/contacts`;
view = await paint(blockDeal.id);
const buyerRow = view.deal.participants.find((p) => p.contactId === 'c-bagent' && p.role === 'Buyer Agent');
const larryEmail = view.deal.participants.find((p) => p.contactId === 'c-lagent').contact.email;
view.app.querySelector(`[data-edit="${buyerRow.id}"]`).click();
await wait(30);
m = modalEl();
m.querySelector('[name=email]').value = larryEmail;
await setSelect(m, m.querySelector('[name=contactType]'), AGENT_TC_TYPE);
await setSelect(m, m.querySelector('[data-tc-assigned-sel]'), LISTING_AGENT_TC);
clearToasts();
m.querySelector('#ecf').dispatchEvent(ev('submit'));
await wait(40);
ok(toastText().includes(listingMsg), 'typing the listing agent email on a different person is still refused');
ok(modalEl() && modalEl().querySelector('[name=email]').value === larryEmail, 'the refused edit keeps the email that was typed');
const blockedDeal = await api.getDeal(blockDeal.id);
const blockedBianca = blockedDeal.participants.find((p) => p.contactId === 'c-bagent');
ok(blockedBianca.role === 'Buyer Agent' && blockedBianca.contact.email !== larryEmail && blockedDeal.participants.some((p) => p.contactId === 'c-lagent' && p.role === 'Listing Agent'), 'the buyer\'s agent and the listing agent are unchanged after the refusal');

console.log(fail ? `ff-118: ${fail} failed` : 'ff-118 passed');
if (fail) process.exit(1);
