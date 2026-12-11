/* ESIGN-BACK (John Coester, test video Dec 10 2026 7:04 PM ET): after signing, a "Go to my portal" button opens the signer's order
 * (#/deals/<id>); signed out, the portal asks them to sign in and then returns to that order (PR 612's saved-link rule). Checks the button,
 * the order id the page gets (mock + database file) and the sign-in return wiring. Database rules: test/test-esign-back-sql.sh. */
import { readFileSync } from 'node:fs';
import { portalHref, roomMessage } from '../js/pages/esign-room.js';
import { readSavedFileReturn, FILE_RETURN_KEY } from '../js/data/agent-open-tasks.js';

const mem = new Map(); globalThis.sessionStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const returns = (h) => { sessionStorage.setItem(FILE_RETURN_KEY, h); return readSavedFileReturn({ consume: true }) === h; };

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const DEAL = '6f1c2a3b-4d5e-4f60-8a71-92b3c4d5e6f7';

ok(portalHref({ dealId: DEAL }) === `#/deals/${DEAL}`, 'the button opens the order: #/deals/<id>');
ok(portalHref({ dealId: 'deal-4' }) === '#/deals/deal-4', 'demo order ids work too');
ok(portalHref({ dealId: '' }) === '' && portalHref({}) === '' && portalHref(null) === '', 'no order id, no button');
ok(['../x', 'a/b', 'x?y', '<b>', 'javascript:alert(1)', 'a'.repeat(65)].every((id) => portalHref({ dealId: id }) === ''), 'an odd order id never becomes a link');
ok(portalHref({ dealId: DEAL }, `#/deals/${DEAL}/tasks/t1`) === `#/deals/${DEAL}/tasks/t1`, 'came from the portal: goes back where they were');
ok(returns(`#/deals/${DEAL}`) && returns('#/deals/deal-4'), 'the order link is one the sign-in return (PR 612) accepts');

for (const status of ['signed', 'declined', 'cancelled', 'expired']) {
  const h = String(roomMessage({ status, dealId: DEAL, docName: 'X.pdf' }));
  ok(h.includes(`href="#/deals/${DEAL}"`) && h.includes('Go to my portal'), `the ${status} screen has Go to my portal`);
}
ok(!String(roomMessage({ status: 'invalid', dealId: DEAL })).includes('Go to my portal'), 'a not-valid link has no portal button');
ok(!String(roomMessage({ status: 'expired' })).includes('Go to my portal'), 'no order id: no button');

const page = read('js/pages/esign-room.js');
ok(/You're done signing[\s\S]{0,600}portalBtn\(v, portalBack\)/.test(page), 'the done-signing screen shows the button');
ok(/status: 'declined', dealId: v\.dealId/.test(page), 'after declining, the button still knows the order');
const app = read('js/app.js');
ok(/route\.page === 'deal'\) \{ try \{ sessionStorage\.setItem\(RETURN_KEY, location\.hash\)/.test(app), 'signed out on an order link, the portal saves it for after sign-in');
ok(/goAfterLogin[\s\S]{0,400}readSavedFileReturn\(\{ consume: true \}\)/.test(read('js/pages/entry.js')), 'sign-in goes back to the saved order');

const mock = read('js/data/mock-part-esign-room.js');
ok(/status: 'ready', access, dealId: r\.dealId/.test(mock) && /dealId: f\.r \? f\.r\.dealId : null/.test(mock), 'demo data gives the page the order id');
const sql = read('supabase/migrations/20261211010000_esign_back.sql');
ok(/'dealId', q\.deal_id/.test(sql) && /'dealId', case when f\.request_id is not null/.test(sql), 'the database file adds the order id for real links only');
ok(/perform private\.assert_esign_service\(\)/.test(sql), 'still the edge function only');
ok(read('supabase/rollbacks/20261211010000_esign_back.sql').includes('create or replace function private.esign_room_open'), 'rollback included');

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('esign back passed');
