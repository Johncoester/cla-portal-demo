/* Deals email templates. Janine Santos, Dec 9 2026: Clone should offer Deals.
 * A Deals template can be created. A Leads template can be cloned onto Deals.
 * Insert Template on a Deal fills the fields the Deal page shows. A Processor cannot create one.
 * Fake data only. Run: node test/test-crm-template-deals.js */
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { mergeFieldsFor } from '../js/data/crm-templates.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

const api = createMockAdapter({ storage: mem(), sessionStorage: mem(), features: { crm: true } });
await api.signInDev('u-admin');
const before = await api.getCrmEmailTemplate('et-3');
const fields = (await api.crmMergeFields('deal')).map((f) => f.label);
const want = ['Deal Name', 'File Number', 'Property Address', 'State', 'Amount', 'Loan Amount', 'Stage', 'Closing Date', 'Open Date', 'Deal Owner', 'Sales Reps', 'Transaction Type', 'Lender', 'Loan Officer', 'Buyer Agent TC', 'Listing Agent TC', 'Processor'];
ok(want.every((l) => fields.includes(l)), 'Deals merge fields are the fields the Deal page shows');
ok(mergeFieldsFor('deal', {}).some((f) => f.token === '${Deals.File Number}'), 'a Deals field token uses the Deals name');

const made = await api.createCrmEmailTemplate({ module: 'deal', name: 'Deal hello', subject: 'File ${Deals.File Number}', body: '<p>${Deals.Deal Name}</p><p>${Deals.Amount}</p><p>${Deals.Lender}</p><p>${Deals.State}</p>', kind: 'html', status: 'active' });
ok(made.module === 'deal' && made.name === 'Deal hello' && made.createdBy === 'u-admin', 'a Super admin can create a Deals email template');
const offered = await api.listCrmTemplatesFor('deal');
ok(offered.some((t) => t.id === made.id) && !offered.some((t) => t.id === 'et-3'), 'Insert Template on a Deal offers Deals templates only');

const filled = await api.composeCrmEmail(made.id, 'deal', 'deal-1');
ok(filled.subject.includes('MD-26-97183'), 'Insert Template fills the file number');
ok(filled.html.includes('145 Main Street') && filled.html.includes('$485,000') && filled.html.includes('Example Home Loans (fake)') && filled.html.includes('<p>MD</p>'), 'Insert Template fills the address, the amount, the lender, and the state from the Deal');
const partyTpl = await api.createCrmEmailTemplate({ module: 'deal', name: 'Deal parties', subject: '${Deals.Buyer 1 Name}|${Deals.Buyer 1 Email}|${Deals.Seller Email}|${Deals.Buyer Agent Phone}|${Deals.Listing Agent Name}|${Deals.Lender Name}|${Deals.Loan Officer Email}|${Deals.Processor Phone}', body: '<p>${Deals.Buyer Agent 2 Name}</p>', kind: 'html', status: 'active' });
const people = await api.composeCrmEmail(partyTpl.id, 'deal', 'deal-1');
ok(people.subject === 'Ben Buyer|ben.buyer@example.test|sally.seller@example.test|301-555-0105|Larry Listing-Agent|Linda Lender|linda.lender@example.test|301-555-0101', 'Insert Template fills buyer, seller, agent, lender, loan officer, and processor from the one deal read');
ok(people.html.includes('Morgan Realtor'), 'a second buyer agent is Buyer Agent 2');
ok(fields.includes('Buyer 1 Name') && fields.includes('Seller Email') && fields.includes('Buyer Agent Phone') && fields.includes('Listing Agent Name') && fields.includes('Lender Name') && fields.includes('Transaction Coordinator Name'), 'Deals offers the deal contacts as merge fields');

const cloned = await api.duplicateCrmEmailTemplate('et-3', { name: 'Lead note for a deal', module: 'deal' });
ok(cloned.id !== 'et-3' && cloned.module === 'deal' && cloned.name === 'Lead note for a deal' && cloned.createdBy === 'u-admin' && cloned.subject === before.subject, 'a Leads template can be cloned onto Deals');
const original = await api.getCrmEmailTemplate('et-3');
ok(original.module === 'lead' && original.name === before.name && original.subject === before.subject, 'cloning onto Deals leaves the Leads template unchanged');

await api.signInDev('u-proc');
let refused = '';
try { await api.createCrmEmailTemplate({ module: 'deal', name: 'Processor deal', subject: 'No' }); } catch (e) { refused = e.message; }
ok(refused === 'The Processor has read-only access to the CRM.', 'a Processor cannot create a Deals template');

const domPath = '/tmp/domtest/node_modules/linkedom/worker.js';
const { parseHTML } = await import(domPath);
const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
globalThis.location = { hash: '#/crm/templates/et-3', search: '' };
globalThis.confirm = () => true;
const { templatesPage } = await import('../js/pages/crm-templates.js');
const { toText } = await import('../js/ui.js');
await api.signInDev('u-sp');
const me = await api.crmMe();
const view = await templatesPage({ api, me, params: { id: 'et-3' }, go() {}, refresh() {} });
const root = document.createElement('div');
root.innerHTML = String(toText(view.body));
document.body.appendChild(root);
await view.mount(root);
root.querySelector('[data-clone-tpl]').click();
const options = [...document.querySelector('[data-clone-module]').options].map((o) => o.value);
ok(options.includes('deal') && options.includes('lead') && options.includes('opportunity'), 'Clone offers Deals along with the other template modules');

console.log(fail ? fail + ' failed' : 'crm template deals passed');
process.exit(fail ? 1 : 0);
