/* FF-119 (Francis Santos, Nov 30 2026, confirmed 4:45 PM ET).
 * Fake names only. Parties uses the same assigned role as Contacts.
 * Rule 5: test-ff-105 expects the longer coordinator titles because Francis
 * confirmed those words. The stored roles are unchanged. */
import { readFileSync } from 'node:fs';
import { buildOrderOverview } from '../js/data/order-overview.js';
import { toText } from '../js/ui.js';
import { assignedPartyRole, shownAsOwnAgent, shownAsSideCoordinator, SELLING_AGENT_TC_TITLE, LISTING_AGENT_TC_TITLE } from '../js/data/party-role.js';
import { partiesList, staffRoleTitle } from '../js/pages/deal.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };

const sellingAgent = { id: 'dp-agent', role: 'Buyer Agent', contactId: 'c-agent', contact: { id: 'c-agent', firstName: 'Ada', lastName: 'Agent', email: 'ada.agent@example.test', phone: '3015550101', company: 'Harbor Realty', contactType: 'realtor' } };
const coordinator = { id: 'dp-tc', role: 'Buyer Agent', contactId: 'c-tc', contact: { id: 'c-tc', firstName: 'Casey', lastName: 'Coordinator', email: 'casey.coordinator@example.test', phone: '3015550102', company: '', contactType: 'agent_tc' } };
const listingAgent = { id: 'dp-list', role: 'Listing Agent', contactId: 'c-list', contact: { id: 'c-list', firstName: 'Lee', lastName: 'Lister', email: 'lee.lister@example.test', phone: '3015550103', company: 'Bay Listings', contactType: 'realtor' } };
const listingTc = { id: 'dp-ltc', role: 'Listing Agent', contactId: 'c-ltc', contact: { id: 'c-ltc', firstName: 'Terry', lastName: 'Helper', email: 'terry.helper@example.test', phone: '3015550104', company: '', contactType: 'agent_tc' } };
const people = [
  { id: 'dp-buyer', role: 'Client-Buyer', contactId: 'c-buyer', contact: { id: 'c-buyer', firstName: 'Bo', lastName: 'Buyer', email: 'bo.buyer@example.test', phone: '3015550105', company: '', contactType: 'buyer_seller' } },
  { id: 'dp-seller', role: 'Client-Seller', contactId: 'c-seller', contact: { id: 'c-seller', firstName: 'Sam', lastName: 'Seller', email: 'sam.seller@example.test', phone: '3015550106', company: 'Peak LLC', contactType: 'buyer_seller' } },
  sellingAgent, coordinator, listingAgent, listingTc,
];
const deal = {
  id: 'deal-ff119', fileNumber: 'MD-26-00000', transactionType: 'Purchase', purchasePrice: 100, loanAmount: 0,
  openDate: '2026-11-01', closingDate: '2026-12-01', stage: 1, status: 'Open', state: 'MD',
  processorName: 'Pat Processor', processorId: 'u-proc', participants: people,
};
const staff = { id: 'u-proc', role: 'Processor' };
const ov = buildOrderOverview({ deal, me: staff, tasks: [], documents: [], threads: [], activity: [] });

ok(assignedPartyRole(coordinator, people) === 'Buyer Agent TC', 'a transaction coordinator saved on the buyer-agent row is the selling-side coordinator when another agent is already there');
ok(assignedPartyRole(sellingAgent, people) === 'Buyer Agent', 'the realtor on the buyer-agent row stays the selling agent');
ok(assignedPartyRole(listingTc, people) === 'Listing Agent TC', 'the same rule applies on the listing side');
ok(assignedPartyRole({ role: 'Buyer Agent TC', contact: { contactType: 'realtor' } }, people) === 'Buyer Agent TC', 'a coordinator already stored as Buyer Agent TC stays that role');
ok(assignedPartyRole(coordinator, [coordinator]) === 'Buyer Agent', 'the only buyer agent is not moved off the agent row');
const sameMailAgent = { role: 'Listing Agent', contactId: 'c-dup-a', contact: { id: 'c-dup-a', email: 'same.person@example.test', contactType: 'realtor' } };
const sameMailTc = { role: 'Listing Agent', contactId: 'c-dup-b', contact: { id: 'c-dup-b', email: 'same.person@example.test', contactType: 'agent_tc' } };
ok(assignedPartyRole(sameMailTc, [sameMailAgent, sameMailTc]) === 'Listing Agent', 'the same email is the same person, so the screen does not call them a second agent');

ok(staffRoleTitle({ fileRole: 'Buyer Agent TC' }) === SELLING_AGENT_TC_TITLE, 'staff Parties spells out Selling Agent Transaction Coordinator');
ok(staffRoleTitle({ fileRole: 'Listing Agent TC' }) === LISTING_AGENT_TC_TITLE, 'staff Parties spells out Listing Agent Transaction Coordinator');
ok(staffRoleTitle({ label: 'Buyer Agent' }) === 'Selling Agent', 'a buyer agent with no coordinator type is still Selling Agent');

const staffHtml = toText(partiesList(deal, ov, true, { edit: true, source: '', sourceLabel: '' }));
const caseyRow = staffHtml.slice(staffHtml.indexOf('data-party="Transaction coordinator"'), staffHtml.indexOf('data-party="Transaction coordinator"') + 700);
ok(staffHtml.includes('Selling Agent Transaction Coordinator') && caseyRow.includes('Casey') && !caseyRow.includes('Casey Coordinator</span>'), 'staff Parties shows the coordinator by the full selling-side title');
ok(staffHtml.includes('Listing Agent Transaction Coordinator') && staffHtml.includes('Terry'), 'staff Parties shows the listing coordinator by the full title');
ok(staffHtml.includes('>Selling Agent<') && staffHtml.indexOf('>Selling Agent<') < staffHtml.indexOf('Selling Agent Transaction Coordinator') && staffHtml.includes('Ada'), 'the realtor stays Selling Agent and is listed before the coordinator');
ok(caseyRow.includes('Selling Agent Transaction Coordinator') && !caseyRow.includes('>Selling Agent<'), 'the coordinator row is not also labeled Selling Agent');
ok(caseyRow.includes('Ada Agent') && !caseyRow.includes('Casey Coordinator,'), 'the coordinator note names the agent, not the coordinator');

const agentHtml = toText(partiesList(deal, buildOrderOverview({ deal: { ...deal, myRole: 'Buyer Agent', myRoles: ['Buyer Agent'] }, me: { id: 'u-agent', role: 'Outside user' }, tasks: [], documents: [], threads: [], activity: [] }), false));
const agentCasey = agentHtml.slice(agentHtml.indexOf('data-party="Transaction coordinator"'), agentHtml.indexOf('data-party="Transaction coordinator"') + 500);
ok(agentCasey.includes('Transaction coordinator') && agentCasey.includes('Casey') && !agentHtml.includes('Selling Agent Transaction Coordinator'), 'an agent overview uses Transaction coordinator, not the staff title');
ok(agentHtml.includes('>Buyer Agent<') && agentHtml.includes('Ada'), 'the agent overview still shows the realtor as Buyer Agent');
ok(!agentCasey.includes('>Buyer Agent<'), 'the coordinator is not labeled Buyer Agent on the agent overview');

const salesHtml = toText(partiesList(deal, buildOrderOverview({ deal, me: { id: 'u-sales', role: 'Sales Person' }, tasks: [], documents: [], threads: [], activity: [] }), true, { edit: false, source: '', sourceLabel: '' }));
ok(salesHtml.includes('Selling Agent Transaction Coordinator') && salesHtml.includes('Casey'), 'a sales person sees the same staff Parties title');

ok(shownAsOwnAgent(sellingAgent, people, 'buyer') && !shownAsOwnAgent(coordinator, people, 'buyer'), 'a buyer sees the realtor as their agent and not the coordinator');
ok(shownAsSideCoordinator(coordinator, people, 'buyer') && !shownAsSideCoordinator(coordinator, people, 'seller'), 'a buyer sees that person as their side coordinator');
ok(shownAsOwnAgent(listingAgent, people, 'seller') && shownAsSideCoordinator(listingTc, people, 'seller'), 'a seller sees the listing realtor as their agent and the helper as their coordinator');
ok(!shownAsOwnAgent(listingTc, people, 'seller') && !shownAsSideCoordinator(sellingAgent, people, 'buyer'), 'a realtor is not shown as a coordinator');

const src = readFileSync('js/data/party-role.js', 'utf8');
const mig = readFileSync('supabase/migrations/20261131470000_ff119_party_role.sql', 'utf8');
const rb = readFileSync('supabase/rollbacks/20261131470000_ff119_party_role.sql', 'utf8');
ok(mig.includes("contact_type = 'agent_tc'") && mig.includes("dp.role in ('Buyer Agent', 'Listing Agent')") && mig.includes('ff119_party_role_repair') && mig.includes('Not applied by this commit'), 'the database file repairs only a coordinator contact stored as the agent when another agent is already on the file');
ok(mig.includes("transaction_type is distinct from 'Refinance'") && mig.includes('tc_is_staff') && mig.includes("statement_timeout = '60s'") && mig.includes('placed_ids') && mig.includes('raise notice'), 'the repair skips a refinance and a staff login, records rows the link places, and says how many');
ok(!mig.includes('bxixxgcqxmtzkrolywas') && !/clatestportal/i.test(mig) && rb.includes('ff119_party_role_repair') && rb.includes('old_role') && rb.includes('delete from public.tasks') && rb.includes('placed_ids'), 'the repair does not name production or a real inbox, and the rollback removes placed rows before restoring the role');
ok(src.includes('samePartyPerson') && src.includes('emailOf') && mig.includes('private.same_person'), 'the screen and the database file treat the same email as the same person');

console.log(fail ? fail + ' failed' : 'ff-119 party role passed');
if (fail) process.exit(1);
