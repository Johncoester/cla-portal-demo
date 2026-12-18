/* MF-169 (Matt Landsberg, Portal Feedback Dec 16 2026, Gmail 1a27febd80ca6c04; confirmed Dec 16 3:49 PM ET, Gmail 1a2809e2634dba7c):
 * the wire awareness checkbox stays only for buyers and sellers; agents do not get it. TCs are treated like agents (flagged in the PR). Fake data only. */
import { readFileSync } from 'node:fs';
import { agreementsForViewer, keepsWireAwareness } from '../js/data/wire-fraud-buyer.js';
import { AGREEMENTS } from '../js/data/agreements.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const ags = AGREEMENTS.map((a) => ({ ...a, myAck: null }));
const view = (user, needed = true) => agreementsForViewer(user, { agreements: ags, needed, pending: 3 });

ok(keepsWireAwareness({ role: 'Client-Buyer' }) && keepsWireAwareness({ role: 'Client-Seller' }), 'buyers and sellers keep the wire awareness checkbox');
ok(!keepsWireAwareness({ role: 'Buyer Agent' }) && !keepsWireAwareness({ role: 'Listing Agent' }), 'buyer agents and listing agents do not');
ok(!keepsWireAwareness({ role: 'Transaction Coordinator' }), 'a Transaction Coordinator is treated like an agent');
ok(keepsWireAwareness({ role: 'Client-Buyer', roles: ['Client-Buyer', 'Buyer Agent'] }), 'someone who is a buyer and an agent on the file keeps it');

for (const role of ['Buyer Agent', 'Listing Agent', 'Transaction Coordinator']) {
  const r = view({ role });
  ok(r.wireAwarenessHidden === true && r.pending === 2, role + ': wire awareness hidden, pending counts privacy and e-consent only (pending ' + r.pending + ')');
  ok(r.agreements.length === 3 && r.agreements.some((a) => a.code === 'wire_fraud'), role + ': the Wire Fraud Warning text is still listed');
}
for (const role of ['Client-Buyer', 'Client-Seller']) {
  const r = view({ role });
  ok(!r.wireAwarenessHidden && r.pending === 3, role + ': unchanged, all three agreements to acknowledge');
}
ok(!view({ role: 'Processor' }, false).wireAwarenessHidden, 'staff status view unchanged');
const done = agreementsForViewer({ role: 'Buyer Agent' }, { agreements: ags.map((a) => (a.code !== 'wire_fraud' ? { ...a, myAck: { at: 'x' } } : a)), needed: true, pending: 1 });
ok(done.pending === 0, 'agent who did privacy and e-consent has nothing pending');

const page = readFileSync(new URL('../js/pages/dealagreements.js', import.meta.url), 'utf8');
ok(page.includes("const askFor = (a) => r.needed && !(r.wireAwarenessHidden && a.code === 'wire_fraud');"), 'the Agreements page asks for the wire checkbox only when it is not hidden');
ok(!page.includes(": r.needed ? html"), 'the old checkbox condition is replaced');
console.log(fail ? fail + ' failed' : 'mf-169 passed');
if (fail) process.exit(1);
