/* MF-121 (Matt Landsberg, Dec 6 2026; answer Dec 7: "each side can have its own TC").
 * Place Order step 5 has a Transaction coordinator box under the Buyer agent card AND under the Listing agent card.
 * Each box saves its own side (Buyer Agent TC / Listing Agent TC). The old single shared box and its "Which agent are they linked to?" question are gone.
 * Fake data only. No SQL. */
import { readFileSync } from 'node:fs';
import { createMockAdapter } from '../js/data/mock-adapter.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const page = readFileSync(new URL('../js/pages/ordernew.js', import.meta.url), 'utf8');

const grid = page.slice(page.indexOf("panel('agents'"), page.indexOf("'The realtors on each side"));
const iB = grid.indexOf("agentCard('Buyer Agent'"), iBT = grid.indexOf('agentTcCard(BUYER_AGENT_TC)'), iL = grid.indexOf("agentCard('Listing Agent'"), iLT = grid.indexOf('agentTcCard(LISTING_AGENT_TC)');
ok(iB >= 0 && iBT > iB && iL > iBT && iLT > iL, 'the Agents step shows buyer agent, buyer TC, listing agent, listing TC in that order');
ok(page.includes('data-agent-tc="${role}" data-dir="p:${role}"') && page.includes('<input type="hidden" name="p:${role}" value="">'), 'each TC box has its own directory picker and its own p:<role> field');
ok(page.includes("[BUYER_AGENT_TC]: mountDir(BUYER_AGENT_TC), [LISTING_AGENT_TC]: mountDir(LISTING_AGENT_TC)"), 'each TC box has its own picker');
ok(!page.includes('Which agent are they linked to?') && !page.includes('data-tc-agent') && !page.includes('AGENT_TC_PICK'), 'the single shared TC box and its which-agent question are gone');
ok(page.includes("Listing agent's transaction coordinator") && page.includes("Buyer agent's transaction coordinator"), 'each box says which side it is for');
ok(page.includes("TC_SIDES.forEach((r) => { const tcCard = $(`[data-agent-tc=\"${r}\"]`, root); if (tcCard) tcCard.hidden = on; })"), 'a refinance hides both TC boxes');
ok(page.includes("...Object.entries(pickers).filter(([role, pk]) => pk && pk.value && counts(role)"), 'each TC picker is saved with its own stored role');
ok(page.includes("Add the ${role === LISTING_AGENT_TC ? 'listing' : \"buyer's\"} agent first."), 'a TC without an agent on that side is refused with a plain sentence');

// two different TCs, one per side, save on one order
const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-proc');
const deal = await api.createDeal({ street: '121 Each Side Lane', city: 'Rockville', state: 'MD', zip: '20850', openDate: '2026-12-08', transactionType: 'Purchase', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-bagent', 'Buyer Agent');
await api.addParticipant(deal.id, 'c-lagent', 'Listing Agent');
const contacts = await api.listContacts('');
const tcs = contacts.filter((c) => c.id !== 'c-bagent' && c.id !== 'c-lagent').slice(0, 2);
ok(tcs.length === 2, 'two other contacts exist to act as coordinators');
await api.addParticipant(deal.id, tcs[0].id, 'Buyer Agent TC');
await api.addParticipant(deal.id, tcs[1].id, 'Listing Agent TC');
const after = await api.getDeal(deal.id);
const role = (r) => after.participants.filter((p) => p.role === r && !p.removed).map((p) => p.contactId);
ok(role('Buyer Agent TC').join() === tcs[0].id && role('Listing Agent TC').join() === tcs[1].id, 'the buyer side and the listing side each keep their own coordinator');

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('all passed');
