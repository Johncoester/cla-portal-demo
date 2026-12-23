/* MF-171 (Matt Landsberg, "Portal Feedback Dec 16", Dec 16 2026, Gmail 1a27febd80ca6c04: "Move the New Messages
 * notification to the tab newly added at the top, per instruction #3"; confirmed Dec 16 2026 3:49 PM ET, Gmail 1a2809e2634dba7c,
 * "yes, keep the bell"; tracker row 678): on a phone, the file's unread messages count shows on the top Inbox / Messages button
 * that MF-170 put next to This File. The top bell and the Inbox badge in the This File menu stay as they are.
 * Source checks only. No browser, no database.
 * Run: node test/test-mf-171-mobile-inbox-badge.js */
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const app = read('js/app.js');
const css = read('css/portal.css');
const html = read('index.html');
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const line = (src, needle) => src.split('\n').find((l) => l.includes(needle)) || '';

// the count is the same one the This File menu's Inbox badge uses (deal.unread), so no new read or page call
ok(line(app, 'const link = (tab, label, cls, beta)').includes("tab === 'inbox' && deal && deal.unread ? html"), 'the This File menu still shows the Inbox unread badge from deal.unread');
ok(app.includes('const quickUnread = deal && Number(deal.unread) > 0 ? Number(deal.unread) : 0;'), 'the top button count is the file\'s unread messages (deal.unread), only when there is at least one');
const quick = line(app, 'const thisFileQuick = dealNav ?');
ok(/quickBtn\('inbox',[^\n]*, t === 'inbox', quickUnread, quickLateCount\)/.test(quick), 'the top Inbox / Messages button gets the unread count');
ok(!/quickBtn\('tasks'[^\n]*, quickUnread/.test(app) && !/quickBtn\('documents'[^\n]*, quickUnread/.test(quick), 'Tasks and Documents do not get the messages count');
const btn = line(app, 'const quickBtn = ');
ok(btn.includes('data-mf171-inbox-badge') && btn.includes('class="nav-badge this-file-quick-badge"'), 'the count is drawn as the same kind of badge as the file menu');
ok(/badge \? html/.test(btn) && /badge \? html[^\n]*this-file-quick-badge/.test(btn), 'no badge is drawn when there are no unread messages');
ok(quick.includes("isClient(deal.myRole) ? 'Messages' : 'Inbox'"), 'the button keeps the name the role already sees (Inbox, or Messages for a client)');

// the bell stays
ok((app.match(/<button class="bell" data-bell/g) || []).length >= 2, 'the top bell stays in both the staff/agent shell and the light client shell');
ok(!/quickUnread[^\n]*bell|bell[^\n]*quickUnread/.test(app), 'the bell count is not tied to the new button');

// phone only: the badge styling sits in the 860px phone block with the MF-170 buttons; on a computer the buttons stay hidden
const at = css.indexOf('/* MF-171 (Matt');
ok(at > 0, 'portal.css has the MF-171 phone badge rule');
const mediaStart = css.slice(0, at).lastIndexOf('@media');
ok(/@media \(max-width: 860px\)/.test(css.slice(mediaStart, at)), 'the MF-171 badge rule is inside the 860px phone breakpoint');
ok(css.slice(0, mediaStart).includes('.this-file-quick { display: none; }'), 'on a computer the top buttons (and their badge) stay hidden');
ok(/\.this-file-quick-btn \.this-file-quick-badge[^{]*\{[^}]*background: var\(--orange\)/.test(css.slice(at)), 'the badge uses the same orange as the file menu badge');

// the light file layout (buyers, sellers, agents who are also a buyer or seller, Transaction Coordinators) already shows the count on its top Messages pill
const co = read('js/pages/client-overview.js');
ok(co.includes('BUYER_TAB_LABELS.inbox, n.msg)'), 'buyers and sellers keep the unread count on their top Messages tab');
ok(co.includes("tab('inbox', ") && co.includes("'Messages', n.msg)"), 'agent-clients keep the unread count on their top Messages tab');
ok(/data-tc-tab="Messages">Messages\$\{portalN \?/.test(read('js/pages/tc-overview.js')), 'Transaction Coordinators keep the unread count on their top Messages tab');

ok(html.includes('js/app.js?v=202612221810') && html.includes('css/portal.css?v=202612221810'), 'the published page loads the updated shell and layout styles');

console.log(fail ? fail + ' failed' : 'MF-171 mobile inbox badge passed');
if (fail) process.exit(1);
