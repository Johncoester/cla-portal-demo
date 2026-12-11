/* GMAIL-ONLY-C (John, chat 9:32 AM ET Nov 29 2026): Admin > Gmail Status lists every staff member as Connected or Not connected. */
import { readFileSync } from 'node:fs';
import { canSeeGmailStatus, gmailState, gmailCounts } from '../js/data/gmail-status.js?v=202611314630';
import { render } from '../js/pages/gmail-status.js?v=202611314630';
import { routeAllowed, SECTIONS } from '../js/data/locked-links.js?v=202612102300';
import { routeWs } from '../js/workspace.js?v=202612080470';
import { toText } from '../js/ui.js?v=202611161500';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const admin = { id: 'a', role: 'Admin', isAdmin: true, status: 'active' };
const sup = { id: 's', role: 'Super admin', isAdmin: true, status: 'active' };
const proc = { id: 'p', role: 'Processor', isAdmin: false, status: 'active' };
const tc = { id: 't', role: 'Transaction Coordinator', isAdmin: false, status: 'active' };
const agent = { id: 'g', role: 'Outside', accountRole: 'Buyer Agent', isAdmin: false, status: 'active' };

ok(canSeeGmailStatus(admin) && canSeeGmailStatus(sup) && !canSeeGmailStatus(proc) && !canSeeGmailStatus(tc) && !canSeeGmailStatus(agent) && !canSeeGmailStatus(null), 'only Admins and Super admins see the screen');
const route = { page: 'admin/gmail', params: {} };
ok(routeAllowed(admin, route) && routeAllowed(sup, route) && !routeAllowed(proc, route) && !routeAllowed(tc, route) && !routeAllowed(agent, route), 'the route is refused for every other role');
ok(SECTIONS['gmail-status'] === '/admin/gmail' && routeWs(route) === 'admin', 'it lives under Admin');
ok(gmailState({ gmail: 'connected' })[0] === 'Connected' && gmailState({ gmail: 'not_connected' })[0] === 'Not connected' && gmailState({ gmail: 'needs_reconnect' })[0] === 'Not connected (needs reconnecting)' && gmailState({})[0] === 'Not connected', 'Connected / Not connected labels');
const rows = [
  { profileId: '1', firstName: 'Pat', lastName: 'Processor', email: 'pat@clatitle.com', role: 'Processor', gmail: 'not_connected', gmailEmail: '', connectedAt: null, failed7d: 4 },
  { profileId: '2', firstName: 'Sam', lastName: 'Sales', email: 'sam@clatitle.com', role: 'Sales Person', gmail: 'connected', gmailEmail: 'sam@clatitle.com', connectedAt: '2026-11-28T15:00:00Z', failed7d: 0 },
];
ok(JSON.stringify(gmailCounts(rows)) === JSON.stringify({ total: 2, connected: 1, notConnected: 1 }), 'the counts add up');
let calls = 0;
const v = await render({ api: { async listStaffGmailStatus() { calls++; return rows; } }, user: admin });
const b = toText(v.body);
ok(calls === 1 && v.title === 'Gmail Status', 'one database call per visit');
ok(b.includes('data-gmail-row="1"') && b.includes('data-gmail-state="not_connected"') && b.includes('Not connected') && b.includes('data-gmail-failed="4"'), 'a not-connected processor shows Not connected and 4 emails not sent');
ok(b.includes('data-gmail-state="connected"') && b.includes('Connected') && b.includes('1</strong> of 2 staff connected'), 'a connected staff member shows Connected and the summary');
ok(b.includes('Profile Setting &gt; Gmail &gt; Connect'), 'the page tells people how to connect');
const e = toText((await render({ api: { async listStaffGmailStatus() { throw new Error('42501 boom'); } }, user: admin })).body);
ok(e.includes('data-gmail-status-error') && !e.includes('42501') && !e.includes('boom'), 'a load error shows a plain message, never the raw error');
let refused = false; try { await render({ api: { async listStaffGmailStatus() { return rows; } }, user: proc }); } catch (x) { refused = true; }
ok(refused, 'the page refuses a non-admin even if they type the link');
const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
ok(app.includes("'admin/gmail': () => loadRoute(() => import('./pages/gmail-status.js?v=202611314630'))") && app.includes("if (canSeeGmailStatus(u)) add('gmail-status', 'Gmail Status', '#/admin/gmail', 'inbox')"), 'the shell has the route and the Admin menu item');
process.exit(fail ? 1 : 0);
