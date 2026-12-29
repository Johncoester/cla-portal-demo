/* MF-185 (Matt Landsberg, Dec 27 2026): buyers see Remote (online) in Propose a closing time only on cash deals. Fake data only. */
import { readFileSync } from 'node:fs';
import { proposalPlaces } from '../js/pages/dealclosing.js';
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const ron = (u, d) => proposalPlaces(u, d).includes('Remote (online)');
const loan = { transactionType: 'Purchase', loanAmount: '300000.00' }, cash = { transactionType: 'Purchase', loanAmount: '0.00' };
const buyer = { role: 'Client-Buyer', roles: ['Client-Buyer'] };
ok(!ron(buyer, loan) && proposalPlaces(buyer, loan).join() === 'CLA Title office,Mobile notary', 'buyer on a financed deal: Remote (online) is gone, the other choices stay');
ok(!ron(buyer, { transactionType: 'Refinance' }), 'buyer on a refinance: hidden');
ok(!ron({ role: 'Buyer Agent', roles: ['Buyer Agent', 'Client-Buyer'], selfRep: true }, loan), 'a buyer who is also their own agent: hidden on a financed deal');
ok(ron(buyer, cash) && ron(buyer, { transactionType: 'Purchase', loanAmount: null }), 'buyer on a cash deal keeps Remote (online)');
for (const role of ['Client-Seller', 'Buyer Agent', 'Listing Agent', 'Processor', 'Preprocessor', 'Transaction Coordinator', 'Admin']) ok(ron({ role, roles: [role] }, loan), role + ': unchanged on a financed deal');
const src = readFileSync(new URL('../js/pages/dealclosing.js', import.meta.url), 'utf8');
ok(src.includes('signingAddress ? proposalPlaces(user, deal) : CLOSING_LOCATIONS') && src.includes('${places.map('), 'the Propose window lists only the allowed choices');
ok(src.includes("{ notaryAddress: true }"), 'the staff scheduling window is unchanged');
console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
