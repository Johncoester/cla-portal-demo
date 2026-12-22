/* MF-176 "Mail Boss" (Matt Landsberg, 'Portal Test Feedback Dec 22', Gmail 1a29eaf7466c95e0, Dec 22 2026; answers Gmail
 * 1a29f1ce7245feea and 1a29f389a8159007). A Mail Boss tab on My Orders for CLA operations lists incoming file emails across files,
 * newest first; each row opens that email on the file's Email tab. Fake data only. No browser, no database.
 * Run: node test/test-mf-176-mail-boss.js */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

globalThis.location = { hash: '#/orders', search: '', pathname: '/', href: 'http://localhost/' };
const { canUseMailBoss, mailBossHref, mailFromHash } = await import('../js/data/mail-boss.js');
const orders = await import('../js/pages/orders.js');
const mailBoss = await import('../js/pages/mail-boss.js');

// who sees the tab (same rule as private.mail_boss_allowed)
const allowed = [['Processor', false], ['Preprocessor', false], ['Transaction Coordinator', false], ['Admin', true], ['Super admin', true]];
const refused = [['Sales Person', false], ['Sales Person', true], ['Sales Team', false], ['Sales Team', true], ['Employee', false], ['Employee', true],
  ['Outside user', false], ['Client-Buyer', false], ['Buyer Agent', false]];
for (const [role, isAdmin] of allowed) ok(canUseMailBoss({ id: 'u', role, isAdmin }), role + (isAdmin ? ' (admin)' : '') + ' can use Mail Boss');
for (const [role, isAdmin] of refused) ok(!canUseMailBoss({ id: 'u', role, isAdmin }), role + (isAdmin ? ' + Admin' : '') + ' cannot use Mail Boss');
ok(!canUseMailBoss({ id: 'u', role: 'Processor', status: 'disabled' }), 'a disabled Processor cannot use Mail Boss');
ok(!canUseMailBoss(null), 'signed out cannot use Mail Boss');

// links
ok(mailBossHref({ id: 'e1', dealId: 'd1' }, { role: 'Processor' }, true) === '#/deals/d1/email?mail=e1', 'hosted row opens the file Email tab at that email');
ok(mailBossHref({ id: 'e1', dealId: 'd1' }, { role: 'Processor' }, false) === '#/deals/d1', 'demo row opens the file (no Email tab in demo)');
ok(mailFromHash('#/deals/d1/email?mail=20000000-0000-0000-0000-000000000001') === '20000000-0000-0000-0000-000000000001', 'the Email tab reads the email id from the link');
ok(mailFromHash('#/deals/d1/email') === '' && mailFromHash('#/deals/d1/email?mail=<script>') === '', 'no id, or a bad id, opens nothing extra');

// My Orders: tab shown only for allowed roles; no Mail Boss read on the orders list
const deal = { id: 'd1', fileNumber: 'MD-26-90001', street: '1 Fake St', city: 'Rockville', state: 'MD', zip: '20850', address: '1 Fake St', openDate: '2026-12-01', closingDate: '2026-12-20', status: 'Open', stage: 1, transactionType: 'Purchase' };
let mbReads = 0;
const api = { mode: 'supabase', async listDeals() { return [{ ...deal }]; }, async mailBossList() { mbReads++; return []; } };
for (const [role, isAdmin] of allowed) {
  location.hash = '#/orders';
  const out = String((await orders.render({ api, user: { id: 'u', role, isAdmin, firstName: 'A', lastName: 'B' } })).body);
  ok(out.includes('data-tab="mail-boss"') && out.includes('>#/orders?view=mail'.slice(1)), role + ' sees the Mail Boss tab on My Orders');
}
for (const [role, isAdmin] of refused) {
  location.hash = '#/orders';
  const out = String((await orders.render({ api, user: { id: 'u', role, isAdmin, firstName: 'A', lastName: 'B' } })).body);
  ok(!out.includes('mail-boss'), role + (isAdmin ? ' + Admin' : '') + ' does not see the Mail Boss tab');
}
ok(mbReads === 0, 'My Orders makes no Mail Boss read');

// a refused role that types the Mail Boss address gets Open Orders, not the list
location.hash = '#/orders?view=mail';
const sp = await orders.render({ api, user: { id: 'u', role: 'Sales Person', firstName: 'S', lastName: 'P' } });
ok(String(sp.body).includes('id="otable"') && !String(sp.body).includes('data-mail-boss'), 'Sales Person opening #/orders?view=mail gets Open Orders');

// Mail Boss page: rows newest first as the server returns them, escaped, paged
const rows = Array.from({ length: 50 }, (_, i) => ({ id: 'e' + i, dealId: 'd' + (i % 3), sentAt: new Date(Date.UTC(2026, 11, 22, 15, 0 - i)).toISOString(),
  fromEmail: 'sender' + i + '@example.test', fromName: i === 1 ? '<img src=x onerror=alert(1)>' : 'Sender ' + i, subject: i === 2 ? '<script>alert(2)</script>' : 'Subject ' + i,
  snippet: i === 3 ? '<b>bold</b> preview' : 'Preview ' + i, fileNumber: 'MD-26-9000' + (i % 3), street: i === 4 ? '<i>1</i> Main' : '1 Main St', city: 'Rockville', state: 'MD', zip: '20850',
  fileStatus: i === 5 ? 'Closed' : 'Open', unread: i % 2 === 0 }));
const calls = [];
const mbApi = { mode: 'supabase', async mailBossList(a) { calls.push(a); return calls.length === 1 ? rows : rows.slice(0, 3).map((r) => ({ ...r, id: r.id + 'b' })); } };
location.hash = '#/orders?view=mail';
const view = await orders.render({ api: mbApi, user: { id: 'u', role: 'Processor', firstName: 'P', lastName: 'Q' } });
ok(String(view.body).includes('data-mail-boss') && String(view.title) === 'Mail Boss', 'Processor opening the Mail Boss tab gets the Mail Boss page');
const { document, window } = parseHTML('<!doctype html><html><body><div id="root">' + String(view.body) + '</div></body></html>');
globalThis.document = document; globalThis.window = window;
const root = document.getElementById('root');
view.mount(root);
await new Promise((r) => setTimeout(r, 20));
const lis = [...root.querySelectorAll('[data-mail-boss-row]')];
ok(calls.length === 1 && calls[0].limit === 50 && !calls[0].before, 'opening Mail Boss makes one list read of 50');
ok(lis.length === 50, 'first page shows 50 rows');
ok(lis[0] && lis[0].querySelector('a').getAttribute('href') === '#/deals/d0/email?mail=e0', 'a row links to that email on the file Email tab');
ok(!root.querySelector('img') && !root.querySelector('script') && !root.querySelector('.mb-subject b') && !root.querySelector('.mb-file i'), 'sender, subject, preview and address are escaped');
ok(root.innerHTML.includes('&lt;script&gt;alert(2)&lt;/script&gt;'), 'a subject with HTML shows as text');
const first = lis[0] ? lis[0].textContent : '';
ok(first.includes('Sender 0') && first.includes('Subject 0') && first.includes('Preview 0') && first.includes('MD-26-90000') && first.includes('1 Main St, Rockville MD 20850'), 'a row shows sender, subject, preview, file number and address');
ok(lis.filter((li) => li.classList.contains('unread')).length === 25, 'unread rows are marked from the per-person read data');
ok(lis[5] && lis[5].textContent.includes('Closed'), 'an email on a closed file shows the file status');
const more = root.querySelector('[data-mail-boss-more]');
ok(more && !more.hidden, 'Show older emails appears when a full page came back');
more.click();
await new Promise((r) => setTimeout(r, 20));
ok(calls.length === 2 && calls[1].before && calls[1].before.id === 'e49', 'Show older emails asks for the next page after the last row');
ok(root.querySelectorAll('[data-mail-boss-row]').length === 53 && more.hidden, 'older rows are added and the button hides on the last page');

// refused by the server: plain message
const refusedView = await mailBoss.render({ api: { mode: 'supabase', async mailBossList() { const e = new Error('Mail Boss is for CLA operations: Processors, Preprocessors, CLA Transaction Coordinators and Admins.'); e.mailBossRefused = true; throw e; } }, user: { id: 'u', role: 'Processor' } });
const d2 = parseHTML('<!doctype html><html><body><div id="r2">' + String(refusedView.body) + '</div></body></html>').document;
refusedView.mount(d2.getElementById('r2'));
await new Promise((r) => setTimeout(r, 20));
ok(d2.querySelector('[data-mail-boss-status]').textContent.startsWith('Mail Boss is for CLA operations'), 'a server refusal shows the plain Mail Boss message');

// demo: empty list with a note
const demoView = await mailBoss.render({ api: { mode: 'mock', async mailBossList() { return []; } }, user: { id: 'u', role: 'Transaction Coordinator' } });
ok(String(demoView.body).includes('data-mail-boss-demo'), 'demo mode says file emails are only on the Live Test site');

// source checks
const src = read('js/pages/dealemail.js');
ok(src.includes('mailFromHash(location.hash)') && src.includes('wantBtn.click()'), 'the file Email tab opens the email a Mail Boss link names');
const ad = read('js/data/supabase-gmail.js');
ok(ad.includes("sb.rpc('mail_boss_list'"), 'the hosted adapter reads the list through mail_boss_list');
const sql = read('supabase/migrations/20261222210000_mf176_mail_boss.sql');
ok(!/body_html/.test(sql.split('returns table')[1].split(')')[0]), 'the list never returns body_html');
ok(!/drop policy|alter policy|create policy/i.test(sql), 'no existing policy is changed');

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('all MF-176 checks passed');
