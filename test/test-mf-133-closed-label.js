/* MF-133 (Matt Landsberg, Dec 6 2026): Open Orders should say "Closed", not "Close", for every role.
 * The tab key was already Closed; only the visible label still said Close. Fake data only. */
import { readFileSync } from 'node:fs';

globalThis.location = { hash: '#/orders?s=Open', search: '', pathname: '/', href: 'http://localhost/' };
const { render } = await import('../js/pages/orders.js');

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };

const src = readFileSync(new URL('../js/pages/orders.js', import.meta.url), 'utf8');
ok(src.includes("['Closed', 'Closed']") && !src.includes("['Closed', 'Close']"), 'the Closed tab label is Closed, not Close');

const api = {
  async listDeals() { return []; },
  async listMyTasks() { return []; },
};
const roles = [
  ['u-proc', 'Processor'],
  ['u-admin', 'Super Admin'],
  ['u-bagent', 'Buyer Agent'],
  ['u-lagent', 'Listing Agent'],
  ['u-buyer', 'Client-Buyer'],
  ['u-tc', 'Outside user'],
  ['u-sp', 'Sales Person'],
];
for (const [id, role] of roles) {
  const out = String((await render({ api, user: { id, role, firstName: 'Test', lastName: 'User' } })).body);
  const tab = ((out.match(/data-tab="Closed"[^>]*>([^<]*)/) || [])[1] || '').trim();
  ok(tab === 'Closed', `${role}: the tab reads Closed, not Close`);
}

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('all passed');
