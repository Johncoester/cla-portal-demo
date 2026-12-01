/* FF-117 (Francis Santos, Gmail 1a22e3ad93af96d3, 3:52 PM ET Nov 30 2026,
 * confirmed 1a22e6b74a570a23, 4:45 PM ET). Tracker row 520.
 * Pre-Processor is a designation and its own order assignment beside Processor.
 * Fake people only. No network. No hosted database. */
import { readFileSync } from 'node:fs';
import { portalRoleForDesignation } from '../js/data/hr.js';
import { filterDeals } from '../js/data/task-board.js';
import { buildOrderOverview } from '../js/data/order-overview.js';
import { preprocessorChoices, preprocessorPickLabel, preprocessorPickError } from '../js/data/preprocessor-pick.js';
import { partiesList } from '../js/pages/deal.js';
import { renderClientOverview } from '../js/pages/client-overview.js';
import { toText } from '../js/ui.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { orderOverviewSupabase } from '../js/data/supabase-order-overview.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

ok(portalRoleForDesignation('Pre-Processor') === 'Preprocessor', 'Pre-Processor designation gives the Preprocessor portal role');
ok(portalRoleForDesignation('pre processor') === 'Preprocessor' && portalRoleForDesignation('Preprocessor') === 'Preprocessor', 'a space or the older spelling maps the same way');
ok(portalRoleForDesignation('Processor') === 'Processor', 'Processor is unchanged');
for (const n of ['Administrator', 'CEO', 'Manager', 'Vice-President']) ok(portalRoleForDesignation(n) === 'Employee', n + ' stays HR only');

const mig = read('supabase/migrations/20261131480000_ff117_pre_processor_designation.sql');
const rb = read('supabase/rollbacks/20261131480000_ff117_pre_processor_designation.sql');
ok(/insert into public\.hr_designations \(name, sort\)[\s\S]*'Pre-Processor'[\s\S]*where not exists/.test(mig), 'the database file adds Pre-Processor once');
ok(mig.includes("when 'pre-processor' then 'Preprocessor'") && mig.includes("when 'pre processor' then 'Preprocessor'") && mig.includes("when 'preprocessor' then 'Preprocessor'"), 'the database map accepts both spellings');
ok(!/create policy|alter policy|drop policy/i.test(mig) && !/update public\.profiles/i.test(mig), 'no visibility policy and no change to existing logins');
ok(/update public\.hr_designations g[\s\S]*pre-processor/.test(rb) && rb.includes('Change that employee off Pre-Processor before rolling this back.'), 'rollback archives an unused designation and refuses while someone still has it');
ok(read('js/data/mock-part-hr.js').includes("['hrg-preproc', 'Pre-Processor']"), 'the demo designation list includes Pre-Processor');

const both = { id: 'deal-1', fileNumber: 'MD-26-90001', transactionType: 'Purchase', status: 'Open', stage: 1, processorId: 'u-proc', processorName: 'Paula Processor', processorEmail: 'paula@example.test', preprocessorUserId: 'u-pre', preprocessorName: 'Pat Preprocessor', preprocessorEmail: 'pat@example.test', participants: [] };
const me = { id: 'u-buyer', role: 'Outside user', roles: ['Client-Buyer'] };
const ov = buildOrderOverview({ deal: both, me, tasks: [], documents: [], threads: [], activity: [] });
const proc = ov.parties.find((p) => p.label === 'Processor');
const pre = ov.parties.find((p) => p.label === 'Preprocessor');
ok(proc && proc.name === 'Paula Processor' && pre && pre.name === 'Pat Preprocessor' && proc.profileId !== pre.profileId, 'a file shows a Processor and a Preprocessor at the same time');
const empty = buildOrderOverview({ deal: { ...both, preprocessorUserId: null, preprocessorName: '' }, me, tasks: [], documents: [], threads: [], activity: [] });
ok(empty.parties.filter((p) => p.label === 'Preprocessor').length === 1 && empty.parties.find((p) => p.label === 'Preprocessor').name === 'Not specified', 'no Preprocessor still shows the row, the same way an empty Processor does');

ok(preprocessorPickLabel('Not specified') === 'Choose pre-processor' && preprocessorPickLabel('Pat Preprocessor') === 'Change pre-processor', 'the row button matches the Processor wording');
ok(preprocessorPickError({ currentId: '', nextId: '' }) === 'Choose a Preprocessor, or close this window.', 'saving (none) when nobody is assigned says what to do');
ok(preprocessorPickError({ currentId: 'u-pre', nextId: '' }) === '', 'clearing someone who is assigned is allowed');
const choices = preprocessorChoices([{ id: 'u-pre', firstName: 'Pat', lastName: 'Preprocessor', email: 'pat@example.test', role: 'Preprocessor', status: 'active' }, { id: 'u-proc', firstName: 'Paula', lastName: 'Processor', role: 'Processor', status: 'active' }], '', '');
ok(choices.options.some((o) => o.value === 'u-pre') && !choices.options.some((o) => o.value === 'u-proc'), 'the list is Preprocessors only');

const staffHtml = toText(partiesList(both, ov, true, { edit: true }));
ok(staffHtml.includes('data-pick-preprocessor') && staffHtml.includes('data-pick-processor') && staffHtml.includes('Choose pre-processor') === false && staffHtml.includes('Change pre-processor'), 'staff who can edit get both pickers');
const agentOv = buildOrderOverview({ deal: { ...both, myRole: 'Buyer Agent', myRoles: ['Buyer Agent'] }, me: { id: 'u-bagent', role: 'Outside user', roles: ['Buyer Agent'] }, tasks: [], documents: [], threads: [], activity: [] });
const agentHtml = toText(partiesList(both, agentOv, false, { edit: false }));
ok(agentHtml.includes('data-party="Preprocessor"') && agentHtml.includes('Pat Preprocessor') && !agentHtml.includes('data-pick-preprocessor') && !agentHtml.includes('data-pick-processor'), 'an agent sees the name and does not get the picker');
const dealSrc = read('js/pages/deal.js');
ok(dealSrc.includes('updateDeal(d.id, { preprocessorUserId: nextId })') && !dealSrc.includes('updateDeal(d.id, { preprocessorUserId: nextId, processorId'), 'saving the Preprocessor does not send the Processor again');
const orders = read('js/pages/orders.js');
ok(orders.includes('data-preprocessor-filter') && orders.includes("showRole ? '' : html`<label>Preprocessor"), 'buyers, sellers, and agents do not get the Preprocessor filter');

const rows = [
  { id: 'a', processorId: 'p1', preprocessorUserId: 'r1' },
  { id: 'b', processorId: 'p1', preprocessorUserId: null },
  { id: 'c', processorId: null, preprocessorUserId: 'r1' },
];
ok(filterDeals(rows, { preprocessor: 'assigned' }).map((d) => d.id).join() === 'a,c', 'Preprocessor Assigned does not require a Processor');
ok(filterDeals(rows, { preprocessor: 'unassigned' }).map((d) => d.id).join() === 'b', 'Preprocessor Unassigned keeps a file that still has a Processor');
ok(filterDeals(rows, { processor: 'assigned', preprocessor: 'assigned' }).map((d) => d.id).join() === 'a', 'the two filters apply together');

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-proc');
const made = await api.createDeal({ street: '9 Preprocessor Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc', preprocessorUserId: 'u-preproc' });
const opened = await api.getDeal(made.id);
ok(opened.processorId === 'u-proc' && opened.preprocessorUserId === 'u-preproc', 'a new order stores both people');
await api.updateDeal(made.id, { preprocessorUserId: null });
const cleared = await api.getDeal(made.id);
ok(cleared.processorId === 'u-proc' && !cleared.preprocessorUserId, 'clearing the Preprocessor leaves the Processor');
let rejected = '';
try { await api.updateDeal(made.id, { preprocessorUserId: 'u-proc' }); } catch (e) { rejected = e.message; }
const still = await api.getDeal(made.id);
ok(/active Preprocessor/i.test(rejected) && still.processorId === 'u-proc' && !still.preprocessorUserId, 'a Processor cannot be saved as the Preprocessor, and the order is unchanged');

const buyer = { id: 'u-buyer', role: 'Outside user', roles: ['Client-Buyer'], firstName: 'Ben', email: 'ben@example.test' };
const file = { id: 'deal-1', fileNumber: 'MD-26-90001', street: '9 Preprocessor Lane', city: 'Rockville', state: 'MD', zip: '20850', status: 'Open', stage: 1, transactionType: 'Purchase', processorId: 'u-proc', preprocessorUserId: 'u-pre', preprocessorName: 'Pat Preprocessor', participants: [{ role: 'Client-Buyer', contactId: 'c-buyer', contact: { firstName: 'Ben', lastName: 'Buyer', email: 'ben@example.test', profileId: 'u-buyer', company: '' } }, { role: 'Processor', contactId: 'c-proc', contact: { firstName: 'Paula', lastName: 'Processor', email: 'paula@example.test', phone: '301-555-0101', profileId: 'u-proc', company: 'CLA Title & Escrow' } }] };
const stub = { async getOrderOverview() { return { counts: {}, canShareAccess: false, canRequestUpdate: false, updateTopics: [] }; }, async listUpdateRequests() { return []; }, async listTasks() { return []; }, async listMessageRecipients() { return []; }, async listAgreements() { return { pending: 0 }; }, async listSharedAccess() { return []; } };
const client = await renderClientOverview({ api: stub, user: buyer }, file, []);
const clientHtml = toText(client.body);
ok(clientHtml.includes('data-co-role="Settlement processor"') && clientHtml.includes('data-co-role="Preprocessor"') && clientHtml.includes('Pat Preprocessor'), 'a buyer sees the Preprocessor in the same CLA list as the Processor');
const nobody = await renderClientOverview({ api: stub, user: buyer }, { ...file, preprocessorUserId: null, preprocessorName: '' }, []);
ok(toText(nobody.body).includes('data-co-role="Settlement processor"') && !toText(nobody.body).includes('data-co-role="Preprocessor"'), 'a buyer does not get an empty Preprocessor row');

let profileReads = 0;
const chain = (table) => {
  const q = { select() { return q; }, eq() { return q; }, in() { return q; }, order() { return q; }, maybeSingle() { return Promise.resolve({ data: null, error: null }); }, then(fn) {
    const data = table === 'profiles' ? [{ id: 'u-proc', first_name: 'Paula', last_name: 'Processor', email: 'paula@example.test', phone: '301-555-0101' }, { id: 'u-pre', first_name: 'Pat', last_name: 'Preprocessor', email: 'pat@example.test', phone: '301-555-0115' }] : [];
    return Promise.resolve(fn({ data, error: null }));
  } };
  return q;
};
const camel = (o) => Array.isArray(o) ? o.map(camel) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), camel(v)])) : o;
const hosted = await orderOverviewSupabase({
  sb: { from(table) { if (table === 'profiles') profileReads += 1; return chain(table); } },
  ok: (r) => { if (r && r.error) throw new Error(r.error.message); return r && Object.prototype.hasOwnProperty.call(r, 'data') ? r.data : r; },
  camel,
  me: async () => ({ id: 'u-staff', role: 'Processor' }),
  api: { async getDeal() { return { ...both, participants: [] }; }, async listTasks() { return []; }, async listDocuments() { return []; }, async listThreads() { return []; } },
}).getOrderOverview('deal-1');
const hostedPre = hosted.parties.find((p) => p.label === 'Preprocessor');
ok(profileReads === 1 && hostedPre && hostedPre.email === 'pat@example.test' && hosted.parties.find((p) => p.label === 'Processor').email === 'paula@example.test', 'Processor and Preprocessor email load in one profiles read');

console.log(fail ? fail + ' failed' : 'ff-117 pre-processor passed');
if (fail) process.exit(1);
