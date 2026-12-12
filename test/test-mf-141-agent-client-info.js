// MF-141 (Matt Landsberg, Portal Feedback Dec 11 2026, Agent User item 3): agents do not see the buyer / seller phone and email
// in Parties (File Overview) or Contacts, on either side. Staff, buyers and sellers unchanged; an agent who is the buyer sees their own row.
import { readFileSync } from 'node:fs';
import { agentHidesClientInfo, clientInfoHidden } from '../js/data/agent-client-info.js';
let failed = 0; const ok = (c, m) => { console.log((c ? 'ok ' : 'FAIL ') + m); if (!c) failed++; };
const ba = { id: 'u-ba', role: 'Buyer Agent', roles: ['Buyer Agent'], accountRole: 'Outside user' };
const la = { id: 'u-la', role: 'Listing Agent', roles: ['Listing Agent'], accountRole: 'Outside user' };
const tc = { id: 'u-tc', role: 'Buyer Agent TC', roles: ['Buyer Agent TC'], accountRole: 'Outside user' };
const buyer = { id: 'u-b', role: 'Client-Buyer', roles: ['Client-Buyer'], accountRole: 'Outside user' };
const self = { id: 'u-self', role: 'Buyer Agent', roles: ['Buyer Agent', 'Client-Buyer'], accountRole: 'Outside user' };
ok(agentHidesClientInfo(ba, false) && agentHidesClientInfo(la, false), 'buyer agent and listing agent hide client contact info');
ok(!agentHidesClientInfo(ba, true), 'a staff view never hides');
ok(!agentHidesClientInfo(buyer, false), 'a buyer is unchanged');
for (const [u, n] of [[ba, 'buyer agent'], [la, 'listing agent']]) {
  ok(clientInfoHidden({ label: 'Buyer' }, u, false) && clientInfoHidden({ label: 'Seller' }, u, false) && clientInfoHidden({ label: 'Borrower' }, u, false), n + ': Parties buyer, seller and borrower rows hidden (both sides)');
  ok(clientInfoHidden({ role: 'Client-Buyer' }, u, false) && clientInfoHidden({ role: 'Client-Seller' }, u, false), n + ': Contacts buyer and seller rows hidden');
  ok(!clientInfoHidden({ label: 'Listing Agent' }, u, false) && !clientInfoHidden({ label: 'Processor' }, u, false) && !clientInfoHidden({ label: 'Title Sales Rep' }, u, false), n + ': agents, CLA staff and the sales rep still show');
}
ok(!clientInfoHidden({ label: 'Buyer', profileId: 'u-self' }, self, false) && clientInfoHidden({ label: 'Buyer', profileId: 'other' }, self, false), 'an agent who is the buyer sees their own row only');
ok(typeof isFinite === 'function' && clientInfoHidden({ label: 'Buyer' }, tc, false) === agentHidesClientInfo(tc, false), 'agent TC follows the agent-TC role check');
const deal = readFileSync(new URL('../js/pages/deal.js', import.meta.url), 'utf8');
const contacts = readFileSync(new URL('../js/pages/dealcontacts.js', import.meta.url), 'utf8');
ok(deal.includes("viewer: user })}") && deal.includes('data-client-info-hidden') && deal.includes("agentHid ? '' : tel ?") && deal.includes("agentHid ? '' : em ?"), 'Parties drops phone, email, Call and Email for those rows');
ok(contacts.includes('clientInfoHidden({ role: p.role, profileId: p.contact.profileId || \'\' }, user, staffView)'), 'Contacts drops phone and email for those rows');
if (failed) { console.log(failed + ' failed'); process.exit(1); } else console.log('all passed');
