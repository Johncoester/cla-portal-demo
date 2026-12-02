/* JN-CRM-FIELDS-1. State, lender, loan officer, buyer agent TC, listing agent TC, and processor
 * on the CRM deal record and the Deals list. Fake data only. No network and no database. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { orderFieldsOf, applyOrderFields, ORDER_FIELD_KEYS, isLoanOfficerContact } from '../js/data/crm-deal-order-fields.js';
import { moduleFields, applyCriteria, reportFields } from '../js/data/crm-analytics.js';
import { crmSort } from '../js/data/crm.js';
import { allListCatalogKeys, allListDefaultKeys } from '../js/data/crm-all-columns.js';
import { DEAL_COLS } from '../js/data/crm-deal-cols.js';
import { crmSupabase } from '../js/data/supabase-crm.js';
import { CRM_OFF } from '../js/data/features.js';
import { toText } from '../js/ui.js';

const { window, document } = parseHTML('<!doctype html><html><body><div id="app"></div></body></html>');
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear() { m.clear(); }, key: (i) => [...m.keys()][i], get length() { return m.size; } }; };
window.localStorage = mem(); window.sessionStorage = mem();
globalThis.window = window; globalThis.document = document;
globalThis.localStorage = window.localStorage; globalThis.sessionStorage = window.sessionStorage;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
let hash = '#/crm/deals';
const location = { get hash() { return hash; }, set hash(v) { hash = String(v); }, search: '', pathname: '/', href: 'http://localhost/' };
window.location = location; globalThis.location = location;
window.history = { replaceState() {} };
const NativeForm = globalThis.FormData;
globalThis.FormData = class extends NativeForm {
  constructor(form) {
    super();
    if (form && form.querySelectorAll) form.querySelectorAll('[name]').forEach((el) => { if (!el.disabled) this.append(el.name, el.value || ''); });
  }
};
const nameForms = (root) => { root.querySelectorAll('form').forEach((f) => { f.querySelectorAll('[name]').forEach((el) => { f[el.name] = el; }); }); };

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

const party = (role, contact, extra = {}) => ({ role, contact, removed: false, ...extra });
const blank = orderFieldsOf({});
ok(ORDER_FIELD_KEYS.every((k) => blank[k] === ''), 'a file with none of these values stays blank');
ok(!isLoanOfficerContact({ roleInCompany: 'Loan Officer' }) && isLoanOfficerContact({ lenderRole: 'loan_officer' }), 'a loan officer is the lender contact type, not a job title alone');
const picked = orderFieldsOf({
  state: 'va', lenderName: '  Order Bank (fake) ', lenderContact: 'Typed Contact', processorId: 'u-proc', processorName: 'Paula Processor',
  participants: [
    party('Transaction Coordinator', { firstName: 'Terry', lastName: 'Coordinator' }),
    party('Lender', { firstName: 'Lila', lastName: 'Officer', company: 'Officer Loans', lenderRole: 'loan_officer' }, { createdAt: '2026-02-01', id: 'b' }),
    party('Lender', { firstName: 'Casey', lastName: 'Company', company: 'Order Bank (fake)' }, { createdAt: '2026-01-01', id: 'a' }),
    party('Buyer Agent TC', { firstName: 'Riley', lastName: 'Buyer-TC' }),
    party('Listing Agent TC', { firstName: 'Avery', lastName: 'Listing-TC' }),
    party('Processor', { firstName: 'Other', lastName: 'Person' }),
  ],
});
ok(picked.state === 'va' && picked.lenderName === 'Order Bank (fake)' && picked.loanOfficerName === 'Lila Officer', 'state is the property state, the order lender name wins, and the loan officer party wins over the typed contact');
ok(picked.buyerAgentTcName === 'Riley Buyer-TC' && picked.listingAgentTcName === 'Avery Listing-TC' && picked.processorName === 'Paula Processor', 'the agent transaction coordinators are those roles, and CLA\'s processor id wins over a Processor party');
ok(!picked.buyerAgentTcName.includes('Terry') && !picked.listingAgentTcName.includes('Terry'), 'CLA\'s transaction coordinator is not either agent transaction coordinator');
const fallback = orderFieldsOf({
  state: '', lenderName: '', lenderContact: 'Typed Contact', processorId: null, processorName: '',
  participants: [party('Lender', { firstName: 'Casey', lastName: 'Company', company: 'Fallback Bank' }), party('Processor', { firstName: 'Pat', lastName: 'File' })],
});
ok(fallback.lenderName === 'Fallback Bank' && fallback.loanOfficerName === 'Typed Contact' && fallback.processorName === 'Pat File' && fallback.state === '', 'with no order lender, loan officer, or processor id, the file party and the typed contact are used');
const sameCompany = orderFieldsOf({
  lenderName: '123 Test lender', lenderContact: '  123 TEST lender ',
  participants: [party('Lender', { firstName: '', lastName: '', company: 'Other Co (fake)' })],
});
ok(sameCompany.lenderName === '123 Test lender' && sameCompany.loanOfficerName === '', 'a lender contact that is the lender company, apart from case and outer spaces, is not the loan officer');
const companyFallback = orderFieldsOf({
  lenderName: '', lenderContact: 'TowneBank Mortgage',
  participants: [party('Lender', { firstName: '', lastName: '', company: 'TowneBank Mortgage' })],
});
ok(companyFallback.lenderName === 'TowneBank Mortgage' && companyFallback.loanOfficerName === '', 'when the order has no lender name, a contact equal to the lender company is still blank');
const namedOfficer = orderFieldsOf({
  lenderName: 'TowneBank Mortgage', lenderContact: 'TowneBank Mortgage',
  participants: [party('Lender', { firstName: 'Lila', lastName: 'Officer', company: 'TowneBank Mortgage', lenderRole: 'loan_officer' })],
});
ok(namedOfficer.lenderName === 'TowneBank Mortgage' && namedOfficer.loanOfficerName === 'Lila Officer', 'a loan officer on the file still wins when the typed contact repeats the company');
const spaced = orderFieldsOf({ lenderName: 'Foo  Bar', lenderContact: 'Foo Bar' });
ok(spaced.lenderName === 'Foo Bar' && spaced.loanOfficerName === 'Foo Bar', 'a contact that differs inside the text, not only by outer spaces, is still the loan officer');
const kept = applyOrderFields({ id: 'd', lenderName: 'Kept Bank', state: 'MD' }, { id: 'd', lenderName: '', state: '', loanOfficerName: 'Lila Officer' });
ok(kept.lenderName === 'Kept Bank' && kept.state === 'MD' && kept.loanOfficerName === 'Lila Officer' && kept.buyerAgentTcName === '', 'a blank extra read does not wipe a value the deal already has');

const { dealsPage } = await import('../js/pages/crm-deals.js');
const api = createMockAdapter({ storage: mem(), sessionStorage: mem(), features: { accounting: true, crm: true } });
const users = await api.listDevUsers();
const admin = users.find((u) => u.role === 'Super admin') || users.find((u) => u.isAdmin);
const proc = users.find((u) => u.role === 'Processor');
const sales = users.find((u) => u.role === 'Sales Person');
await api.signInDev(admin.id);
const made = await api.createDeal({ street: '5 Order Field Lane', city: 'Rockville', state: 'VA', zip: '20850', openDate: '2026-06-01', closingDate: '2026-07-15', purchasePrice: '500,000', loanAmount: '400,000', lenderName: 'Order Bank (fake)', lenderContact: 'Typed Contact' });
await api.updateDeal(made.id, { processorId: proc.id });
const mk = async (firstName, lastName, extra) => (await api.createContact({ firstName, lastName, ...extra })).id;
const officer = await mk('Lila', 'Officer', { email: 'jn.lila.officer@example.test', contactType: 'lender', lenderRole: 'loan_officer', company: 'Officer Loans (fake)' });
const buyerTc = await mk('Riley', 'Buyer-TC', { email: 'jn.riley.buyertc@example.test', contactType: 'agent_tc' });
const listingTc = await mk('Avery', 'Listing-TC', { email: 'jn.avery.listtc@example.test', contactType: 'agent_tc' });
await api.addParticipant(made.id, officer, 'Lender');
await api.addParticipant(made.id, buyerTc, 'Buyer Agent TC');
await api.addParticipant(made.id, listingTc, 'Listing Agent TC');
const row = (await api.listCrmDeals({ status: 'All' })).find((r) => r.id === made.id);
const procName = `${proc.firstName || ''} ${proc.lastName || ''}`.trim();
ok(row && row.state === 'VA' && row.lenderName === 'Order Bank (fake)' && row.loanOfficerName === 'Lila Officer', 'the Deals list shows state, lender, and the loan officer from the file');
ok(row.buyerAgentTcName === 'Riley Buyer-TC' && row.listingAgentTcName === 'Avery Listing-TC' && row.processorName === procName, 'the Deals list shows both agent transaction coordinators and CLA\'s processor');
ok(row.buyerAgentTcName === 'Riley Buyer-TC' && !row.buyerAgentTcName.includes('Coordinator'), 'the buyer agent transaction coordinator is that role only');
const detail = await api.getCrmDeal(made.id);
ok(detail.state === 'VA' && detail.loanOfficerName === 'Lila Officer' && detail.buyerAgentTcName === 'Riley Buyer-TC' && detail.listingAgentTcName === 'Avery Listing-TC' && detail.processorName === procName, 'the deal record has the same six values');
const same = await api.createDeal({ street: '8 Same Lender Ln', city: 'Rockville', state: 'MD', zip: '20850', openDate: '2026-06-01', closingDate: '2026-07-15', purchasePrice: '100', loanAmount: '80', lenderName: '123 Test lender', lenderContact: '123 Test lender' });
const sameRow = (await api.listCrmDeals({ status: 'All' })).find((r) => r.id === same.id);
const sameDetail = await api.getCrmDeal(same.id);
ok(sameRow && sameRow.lenderName === '123 Test lender' && sameRow.loanOfficerName === '' && sameDetail.loanOfficerName === '', 'the Deals list and the deal record leave Loan Officer blank when the contact is the lender company');
const sampleDetail = await api.getCrmDeal('deal-1');
ok((sampleDetail.people || []).some((p) => p.role === 'Transaction Coordinator') && sampleDetail.buyerAgentTcName === '' && sampleDetail.listingAgentTcName === '', 'CLA\'s transaction coordinator stays in the people list and does not fill either agent transaction coordinator');
const seeded = (await api.listCrmDeals({ status: 'All' })).find((r) => r.fileNumber === 'MD-26-97183');
ok(seeded && seeded.state === 'MD' && seeded.lenderName === 'Example Home Loans (fake)' && seeded.loanOfficerName === 'Linda Lender' && seeded.processorName === 'Paula Processor' && seeded.buyerAgentTcName === '' && seeded.listingAgentTcName === '', 'the sample file uses its property state, lender name, lender contact, and processor, and has no agent transaction coordinator');
const fields = moduleFields('deals', null);
ok(ORDER_FIELD_KEYS.every((k) => fields.some((f) => f.key === k)) && DEAL_COLS.filter(([k]) => ORDER_FIELD_KEYS.includes(k)).length === 6, 'the six fields are deal columns and deal fields');
ok(allListCatalogKeys('deals', null).filter((k) => ORDER_FIELD_KEYS.includes(k)).length === 6 && ORDER_FIELD_KEYS.every((k) => !allListDefaultKeys('deals', null).includes(k)), 'Manage columns offers the six fields and the usual columns stay on until someone turns these on');
const filtered = applyCriteria([row, seeded], [{ field: 'loanOfficerName', op: 'contains', value: 'Lila' }], fields, { logic: 'and' });
ok(filtered.length === 1 && filtered[0].id === made.id, 'a filter on loan officer keeps the matching deal');
const sorted = crmSort([seeded, row], 'state', 'asc');
ok(sorted[0].state === 'MD' && sorted[1].state === 'VA', 'state sorts like the other text columns');
if (sales) {
  await api.signInDev(sales.id);
  const mine = await api.listCrmDeals({ status: 'All' });
  ok(!mine.some((r) => r.id === made.id), 'a Sales Person who is not on the file does not get it, or its lender and transaction coordinators');
  await api.signInDev(admin.id);
}

const me = await api.crmMe();
hash = '#/crm/deals';
const listPage = await dealsPage({ api, me, cfg: await api.getCrmSettings(), params: { section: 'deals' }, refresh() {} });
const host = document.getElementById('app');
host.innerHTML = toText(listPage.body);
nameForms(host);
if (listPage.mount) listPage.mount(host);
await new Promise((r) => setTimeout(r, 40));
const pick = (key) => host.querySelector(`[data-col-pick="${key}"]`);
ok(ORDER_FIELD_KEYS.every((k) => pick(k) && !pick(k).checked), 'the six columns start unchecked, the same as County');
pick('state').checked = true; pick('state').dispatchEvent(new window.Event('change', { bubbles: true }));
ok(!!host.querySelector('th[data-sort="state"]'), 'turning on State shows that column, and it can be sorted');
const search = host.querySelector('[data-crm-search]');
search.value = 'Lila Officer'; search.dispatchEvent(new window.Event('input', { bubbles: true }));
ok(host.querySelector(`[data-row="${made.id}"]`) && !host.querySelector('[data-row="deal-1"]'), 'the search box finds a deal by the loan officer');
search.value = 'not-a-real-officer'; search.dispatchEvent(new window.Event('input', { bubbles: true }));
ok(host.textContent.includes('Nothing matches') && search.value === 'not-a-real-officer', 'a search that matches nothing says so and keeps what was typed');

const blankPage = await dealsPage({
  api: { getCrmDeal: async () => ({ id: 'd0', name: '1 Blank St', fileNumber: 'VA-26-1', propertyAddress: '1 Blank St', amount: null, loanAmount: null, stage: 'Opened', status: 'Open', people: [], emails: [], state: '', lenderName: '', loanOfficerName: '', buyerAgentTcName: '', listingAgentTcName: '', processorName: '' }), getCrmDealDisbursement: async () => ({}) },
  me, params: { id: 'd0' }, refresh() {},
});
const blankHtml = toText(blankPage.body);
ok(['State', 'Lender', 'Loan Officer', 'Buyer Agent TC', 'Listing Agent TC', 'Processor'].every((label) => blankHtml.includes(label)) && (blankHtml.match(/data-deal-field=/g) || []).length === 6, 'the deal record shows the six fields');
ok((blankHtml.match(/data-deal-field="[^"]+">(?:<span class="muted">)?(?:—|&mdash;)/g) || []).length === 6, 'a blank field shows a dash and not an error');

function client(store) {
  const calls = [];
  const from = (table) => {
    const q = { table };
    const run = () => { calls.push({ op: 'from', table }); const data = store({ op: 'from', table }); const error = data && data.__error ? { message: data.__error } : null; return Promise.resolve({ data: error ? null : data, error }); };
    const api = { select() { return api; }, eq() { return api; }, in() { return api; }, order() { return api; }, then(res, rej) { return run().then(res, rej); } };
    return api;
  };
  const sb = { from, calls, rpc: async (name, args) => { calls.push({ op: 'rpc', name, args }); const data = store({ op: 'rpc', name, args }); const error = data && data.__error ? { message: data.__error } : null; return { data: error ? null : data, error }; } };
  return { sb, calls };
}
const DEAL = '81c35d28-8563-4801-b46e-79aa9313dc9b';
const baseRow = { id: DEAL, name: '1 Main St', fileNumber: 'MD-26-1', propertyAddress: '1 Main St', amount: 1, stage: 'Open', status: 'Open', clientName: 'Ada', contactName: 'Bo' };
let orderCalls = 0;
const hosted = client((q) => {
  if (q.op === 'rpc' && q.name === 'crm_deals') return [baseRow];
  if (q.op === 'rpc' && q.name === 'crm_deal_order_fields') { orderCalls += 1; return [{ id: DEAL, state: 'MD', lenderName: 'Host Bank', loanOfficerName: 'Host Officer', buyerAgentTcName: 'Host Buyer TC', listingAgentTcName: 'Host Listing TC', processorName: 'Host Processor' }]; }
  return [];
});
const hostedApi = crmSupabase({ sb: hosted.sb, ok: (r) => { if (r.error) throw new Error(r.error.message); return r.data; }, camel: (o) => o, me: async () => ({ id: 'u', role: 'Admin', isAdmin: true, email: 'a@example.test' }), flags: { crm: true } });
const listed = await hostedApi.listCrmDeals({ status: 'All' });
ok(listed.length === 1 && listed[0].state === 'MD' && listed[0].lenderName === 'Host Bank' && listed[0].loanOfficerName === 'Host Officer' && listed[0].buyerAgentTcName === 'Host Buyer TC' && listed[0].listingAgentTcName === 'Host Listing TC' && listed[0].processorName === 'Host Processor', 'the hosted list merges one order-fields read onto the deal rows');
ok(hosted.calls.filter((c) => c.op === 'rpc' && c.name === 'crm_deal_order_fields').length === 1 && hosted.calls.filter((c) => c.op === 'rpc' && c.name === 'deal_contacts').length === 0, 'the list asks for the order fields once and does not read contacts per row');
const again = await hostedApi.listCrmDeals({ status: 'Open' });
ok(again[0].processorName === 'Host Processor' && orderCalls === 2, 'each list load asks once, not once per row');
const missingFn = client((q) => {
  if (q.op === 'rpc' && q.name === 'crm_deals') return [baseRow];
  if (q.op === 'rpc' && q.name === 'crm_deal_order_fields') return { __error: 'function crm_deal_order_fields() does not exist' };
  return [];
});
const missingApi = crmSupabase({ sb: missingFn.sb, ok: (r) => { if (r.error) throw new Error(r.error.message); return r.data; }, camel: (o) => o, me: async () => ({ id: 'u', role: 'Admin', isAdmin: true, email: 'a@example.test' }), flags: { crm: true } });
const bare = await missingApi.listCrmDeals({ status: 'All' });
ok(bare.length === 1 && bare[0].fileNumber === 'MD-26-1' && bare[0].state === '' && bare[0].loanOfficerName === '' && bare[0].buyerAgentTcName === '', 'a database without the new read still opens the list and leaves the six fields blank');
await missingApi.listCrmDeals({ status: 'All' });
ok(missingFn.calls.filter((c) => c.name === 'crm_deal_order_fields').length === 1, 'after the read is missing, the next list does not ask again');
const off = crmSupabase({ sb: client(() => []).sb, ok: (r) => r.data, camel: (o) => o, me: async () => ({ id: 'u', role: 'Admin', isAdmin: true }), flags: { crm: false } });
let offMsg = '';
try { await off.listCrmDeals({}); } catch (e) { offMsg = e.message; }
ok(offMsg === CRM_OFF, 'the CRM flag still refuses the list before the order fields are read');

const sql = read('../supabase/migrations/20261202120000_crm_deal_order_fields.sql');
const rb = read('../supabase/rollbacks/20261202120000_crm_deal_order_fields.sql');
ok(sql.includes("set local lock_timeout = '3s'") && rb.includes("set local lock_timeout = '3s'"), 'the database file and the rollback set a 3 second lock timeout');
ok(sql.includes('private.crm_visible_deal_ids()') && sql.includes('Buyer Agent TC') && sql.includes('Listing Agent TC') && sql.includes("c.lender_role = 'loan_officer'") && sql.includes('g.lender_contact') && sql.includes('g.processor_id') && sql.includes('g.state'), 'the read uses the visible files, the two agent roles, the loan officer type, the lender contact, the processor, and the property state');
const fn = sql.slice(sql.indexOf('create function public.crm_deal_order_fields'), sql.indexOf('revoke all on function public.crm_deal_order_fields'));
ok(!fn.includes('tc_user_id') && !fn.includes('Transaction Coordinator') && !/^\s*create policy|^\s*alter policy|enable row level security/im.test(sql), 'the read does not use CLA\'s transaction coordinator and does not change a policy');
ok(rb.includes('drop function if exists public.crm_deal_order_fields()') && !/create policy|alter table/i.test(rb), 'the rollback drops only that function');
ok((fn.match(/c\.is_demo = v_demo/g) || []).length >= 5 && (fn.match(/private\.viewer_is_demo\(\)/g) || []).length === 1 && !fn.includes('private.crm_name('), 'the demo flag is read once and every contacts join uses it; the processor name is read from profiles');

const sqlb = read('../supabase/migrations/20261202130000_crm_deal_order_fields_loan_officer.sql');
const rbb = read('../supabase/rollbacks/20261202130000_crm_deal_order_fields_loan_officer.sql');
const bodyOf = (text) => { const at = text.indexOf('as $$'); const start = at + 'as $$'.length; return text.slice(start, text.indexOf('$$', start)); };
const md5 = (s) => createHash('md5').update(s).digest('hex');
const oldBody = bodyOf(sql);
const newBody = bodyOf(sqlb);
const backBody = bodyOf(rbb);
const cut = (body) => { const a = body.indexOf("      'loanOfficerName',"); const b = body.indexOf("      'buyerAgentTcName',"); return [body.slice(0, a), body.slice(a, b), body.slice(b)]; };
const [oldBefore, oldOfficer, oldAfter] = cut(oldBody);
const [newBefore, newOfficer, newAfter] = cut(newBody);
ok(sqlb.includes("set local lock_timeout = '3s'") && rbb.includes("set local lock_timeout = '3s'"), 'the follow-up database file and its rollback set a 3 second lock timeout');
ok(newBefore === oldBefore && newAfter === oldAfter && newOfficer !== oldOfficer, 'only the loan officer fallback changed from the JN-CRM-FIELDS-1 body');
ok(newOfficer.includes('lower(btrim(g.lender_contact)) = lower(btrim(g.lender_name))') && newOfficer.includes('nullif(btrim(ln.company)'), 'the fallback skips a contact equal to the lender name or the resolved lender');
ok(backBody === oldBody, 'the rollback restores the JN-CRM-FIELDS-1 body byte for byte');
ok(sqlb.includes(md5(oldBody)) && rbb.includes(md5(newBody)) && sqlb.includes(md5(newBody)) && rbb.includes(md5(oldBody)), 'the guards and readbacks name the md5 of the body they expect');
ok((newBody.match(/private\.viewer_is_demo\(\)/g) || []).length === 1 && !newBody.includes('private.crm_name(') && (newBody.match(/c\.is_demo = v_demo/g) || []).length >= 5, 'the follow-up still reads the demo flag once, joins profiles for the processor, and filters every contacts join');
ok(sqlb.includes('security definer') && sqlb.includes('set search_path = pg_catalog, public') && sqlb.includes('grant execute on function public.crm_deal_order_fields() to authenticated') && sqlb.includes('revoke all on function public.crm_deal_order_fields() from public, anon'), 'the follow-up keeps the definer, the search path, and the authenticated-only grant');

console.log(fail ? fail + ' failed' : 'crm deal order fields passed');
process.exit(fail ? 1 : 0);
