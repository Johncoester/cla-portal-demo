/* MF-099 (Matt Landsberg, Portal Feedback Dec 1 2026, confirmed Dec 1 3:16 PM ET).
 * A person added on File Overview shows on Contacts. A buyer, seller, agent, lender,
 * or transaction coordinator is saved once. Processor, Preprocessor, and a salesperson
 * show even when the file has no participant row for them. Fake data only.
 * Rule 5: stamp checks move to 202612011700 so the browser loads this Contacts page. */
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { buyerSellerEntry, manualPartyEntry } from '../js/data/file-party.js';
import { existingContactByEmail } from '../js/data/contact-reuse.js';
import { staffContactsMissingFromParties } from '../js/data/overview-contacts.js';
import { SELLING_AGENT_TC_TITLE } from '../js/data/party-role.js';

globalThis.window = globalThis;
globalThis.document = {
  getElementById() { return null; },
  querySelector() { return null; },
  querySelectorAll() { return []; },
  createElement() { return { style: {}, setAttribute() {}, appendChild() {}, addEventListener() {} }; },
  body: { appendChild() {} },
};
globalThis.location = { hash: '#/deals/x/contacts', href: 'https://testportal.example/#/deals/x/contacts', search: '' };
globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.localStorage = globalThis.sessionStorage;

const { toText } = await import('../js/ui.js');
const { render } = await import('../js/pages/dealcontacts.js');
const { staffRoleTitle } = await import('../js/pages/deal.js');

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

function entryFor(role, fields) {
  if (role === 'Client-Buyer' || role === 'Client-Seller') return buyerSellerEntry({ label: role, ...fields });
  return manualPartyEntry({
    label: role,
    person: `${fields.firstName || ''} ${fields.lastName || ''}`.trim(),
    company: fields.company,
    email: fields.email,
    phone: fields.phone,
    contactType: fields.contactType,
    lenderRole: fields.lenderRole,
  });
}

async function addLikeOverview(api, deal, role, fields) {
  const all = await api.listContacts();
  const entry = entryFor(role, fields);
  if (!entry.ok) return { error: entry.error };
  let id = '';
  const reused = existingContactByEmail(all, fields.email || '');
  if (reused) id = reused.id;
  const before = (await api.listContacts()).filter((c) => String(c.email || '').toLowerCase() === String(fields.email || '').toLowerCase()).length;
  if (!id) {
    const created = await api.createContact(entry.contact);
    id = created.id;
  }
  const after = (await api.listContacts()).filter((c) => String(c.email || '').toLowerCase() === String(fields.email || '').toLowerCase()).length;
  await api.addParticipant(deal.id, id, role);
  return { id, addedContacts: after - before };
}

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-proc');
const processor = await api.getSession();
const made = await api.createDeal({
  street: '9 Party Lane', city: 'Rockville', state: 'MD', zip: '20850', openDate: '2026-12-01',
  transactionType: 'Purchase', purchasePrice: 100, processorId: 'u-proc', claRepresentation: 'both',
});
const blank = buyerSellerEntry({ label: 'Buyer', email: 'only@example.test' });
ok(!blank.ok, 'a party with an email and no name is refused');
ok(!(await api.getDeal(made.id)).participants.some((p) => p.contact && p.contact.email === 'only@example.test'), 'the refused party is not on the file');

const added = [];
for (const [role, fields] of [
  ['Client-Buyer', { firstName: 'Nora', lastName: 'Newbuyer', email: 'nora.newbuyer@example.test', phone: '301-555-0191' }],
  ['Client-Seller', { firstName: 'Owen', lastName: 'Newseller', email: 'owen.newseller@example.test', phone: '301-555-0192' }],
  ['Buyer Agent', { firstName: 'Rita', lastName: 'Newagent', email: 'rita.newagent@example.test', phone: '301-555-0193', company: 'New Brokerage (fake)', contactType: 'realtor' }],
  ['Listing Agent', { firstName: 'Lee', lastName: 'Newlist', email: 'lee.newlist@example.test', company: 'List Co (fake)', contactType: 'realtor' }],
  ['Lender', { firstName: 'Sam', lastName: 'Officer', email: 'sam.officer@example.test', phone: '301-555-0194', company: 'Typed Loans (fake)', contactType: 'lender', lenderRole: 'loan_officer' }],
]) added.push(await addLikeOverview(api, made, role, fields));
ok(added.every((r) => r.id && r.addedContacts === 1), 'each party added from File Overview creates one contact');
const again = await addLikeOverview(api, made, 'Client-Buyer', { firstName: 'Nora', lastName: 'Duplicate', email: 'nora.newbuyer@example.test', phone: '301-555-0100' }).catch((e) => ({ error: e.message }));
ok(/already a Client-Buyer/i.test(again.error || ''), 'adding the same buyer again says they are already on the file');
ok((await api.listContacts()).filter((c) => c.email === 'nora.newbuyer@example.test').length === 1, 'the same email is not saved as a second contact');

await api.addParticipant(made.id, 'c-bagent', 'Buyer Agent');
const tc = await addLikeOverview(api, made, 'Buyer Agent', { firstName: 'Casey', lastName: 'Coordinator', email: 'casey.coordinator@example.test', phone: '301-555-0197', contactType: 'agent_tc' });
ok(tc.id && tc.addedContacts === 1, 'a transaction coordinator added on that path is one contact');

await api.addDealSalesPerson(made.id, 'u-sp');
await api.updateDeal(made.id, { preprocessorUserId: 'u-preproc' });
const full = await api.getDeal(made.id);
const staffPage = await render({ api, user: processor, deal: full, refresh() {} });
const staffHtml = toText(staffPage.body);
for (const name of ['Nora Newbuyer', 'Owen Newseller', 'Rita Newagent', 'Lee Newlist', 'Sam Officer', 'Casey Coordinator']) {
  ok(staffHtml.includes(name), 'Contacts shows ' + name);
}
ok(!staffHtml.includes('Selling Agent Transaction Coordinator') && staffHtml.includes('Transaction coordinator'), 'Contacts says Transaction coordinator, not the Parties title');
ok(staffRoleTitle({ fileRole: 'Buyer Agent TC' }) === SELLING_AGENT_TC_TITLE, 'staff Parties still says Selling Agent Transaction Coordinator');
ok((staffHtml.split('>Paula Processor<').length - 1) === 1, 'the Processor who is already a contact is listed once');
ok(!staffHtml.includes('data-overview-contact="processor"'), 'an existing Processor row is the real contact, not a second one');
ok(staffHtml.includes('Sam Salesperson') && staffHtml.includes('data-overview-contact="sales"'), 'a salesperson added on File Overview shows on Contacts');

const gap = {
  ...full,
  participants: full.participants.filter((p) => p.role !== 'Processor' && p.role !== 'Preprocessor'),
};
const missingRoles = staffContactsMissingFromParties(gap).map((p) => p.role);
ok(missingRoles.includes('Processor') && missingRoles.includes('Preprocessor'), 'a file with no participant row still names the Processor and the Preprocessor');
const gapPage = await render({ api, user: processor, deal: gap, refresh() {} });
const gapHtml = toText(gapPage.body);
ok(gapHtml.includes('Paula Processor') && gapHtml.includes('data-overview-contact="processor"'), 'Contacts shows the Processor when File Overview has them and Contacts had no row');
ok(gapHtml.includes('Pat Preprocessor') && gapHtml.includes('data-overview-contact="preprocessor"'), 'Contacts shows the Preprocessor the same way');
ok((gapHtml.split(`data-contact-row="${added[0].id}"`).length - 1) === 1, 'the buyer is still one row');

await api.signInDev('u-preproc');
const preUser = await api.getSession();
const preDeal = await api.createDeal({
  street: '10 Party Lane', city: 'Rockville', state: 'MD', zip: '20850', openDate: '2026-12-01',
  transactionType: 'Purchase', purchasePrice: 100, processorId: 'u-proc', preprocessorUserId: 'u-preproc', claRepresentation: 'both',
});
const preAdd = await addLikeOverview(api, preDeal, 'Client-Buyer', { firstName: 'Quinn', lastName: 'Borrower', email: 'quinn.borrower@example.test', phone: '301-555-0195' });
const preOpened = await api.getDeal(preDeal.id);
const preHtml = toText((await render({ api, user: preUser, deal: preOpened, refresh() {} })).body);
ok(preAdd.id && preHtml.includes('Quinn Borrower'), 'a Preprocessor can add a buyer on File Overview and see them on Contacts');

await api.signInDev('u-adam');
const admin = await api.getSession();
const adminDeal = await api.createDeal({
  street: '11 Party Lane', city: 'Rockville', state: 'MD', zip: '20850', openDate: '2026-12-01',
  transactionType: 'Purchase', purchasePrice: 100, processorId: 'u-proc', claRepresentation: 'both',
});
const adminAdd = await addLikeOverview(api, adminDeal, 'Client-Seller', { firstName: 'Uma', lastName: 'Seller', email: 'uma.seller@example.test', phone: '301-555-0196' });
const adminHtml = toText((await render({ api, user: admin, deal: await api.getDeal(adminDeal.id), refresh() {} })).body);
ok(adminAdd.id && adminHtml.includes('Uma Seller'), 'an Admin can add a seller on File Overview and see them on Contacts');

await api.signInDev('u-sp');
let salesBlocked = '';
try { await api.createDeal({ street: '12 Party Lane', city: 'Rockville', state: 'MD', zip: '20850', openDate: '2026-12-01', transactionType: 'Purchase', claRepresentation: 'both' }); }
catch (e) { salesBlocked = e.message || String(e); }
ok(/Processor or Admin/i.test(salesBlocked), 'a Sales Person cannot add a party on File Overview');

await api.signInDev('u-proc');
await api.addParticipant(made.id, 'c-buyer', 'Client-Buyer');
await api.addParticipant(made.id, 'c-lagent', 'Listing Agent');
const sellerEmail = 'owen.newseller@example.test';
const listing = (await api.listContacts()).find((c) => c.id === 'c-lagent');
await api.signInDev('u-buyer');
const buyer = await api.getSession();
const buyerDeal = await api.getDeal(made.id);
const buyerHtml = toText((await render({ api, user: buyer, deal: buyerDeal, refresh() {} })).body);
ok(!buyerHtml.includes(sellerEmail) && !buyerHtml.includes(listing.email) && !buyerHtml.includes('Sam Salesperson'), 'a buyer is not shown the seller, the listing agent, or the salesperson');
ok(buyerHtml.includes('Nora Newbuyer'), 'a buyer still sees their own side');

await api.signInDev('u-bagent');
const agent = await api.getSession();
const agentDeal = await api.getDeal(made.id);
const agentHtml = toText((await render({ api, user: agent, deal: agentDeal, refresh() {} })).body);
ok(!agentHtml.includes(listing.email) && !agentHtml.includes('Sam Salesperson') && !agentHtml.includes('data-overview-contact='), 'an agent is not shown the other agent email or staff added only on File Overview');

await api.signInDev('u-proc');
await api.removeDealSalesPerson(made.id, 'u-sp');
const afterRemove = await api.getDeal(made.id);
ok(!staffContactsMissingFromParties(afterRemove).some((p) => p.overviewKind === 'sales'), 'removing the salesperson takes them off Contacts');

console.log(fail ? fail + ' failed' : 'mf-099 overview contacts passed');
if (fail) process.exit(1);
