/* MF-101 (Matt, Dec 2 2026): file Email tab. Unread rows stand out, say "Unread", and have an Unread filter next to Sent / Received. */
import { readFileSync } from 'node:fs';
import { toText } from '../js/ui.js';
import { render as renderEmail } from '../js/pages/dealemail.js';
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const src = read('js/pages/dealemail.js');
const css = read('css/portal.css');
ok(/value="unread" data-mail-dir-filter> Unread/.test(src), 'the Email tab has an Unread filter in the same group as All / Received / Sent');
ok(src.includes("(dir === 'unread' && li.hasAttribute('data-mail-unread'))"), 'the Unread filter uses the unread mark already on each loaded row (no extra page call)');
ok(!/pill\('New'/.test(src) && src.includes("pill('Unread', 'warn')"), 'each unread row shows the word Unread');
ok(src.includes('data-mail-unread-tag') && /tag\.remove\(\)/.test(src), 'the Unread word goes away when the message is opened');
ok(src.includes('No unread email on this file.'), 'an empty Unread filter says so in plain words');
ok(/\.mail-msg\.unread \{[^}]*background: var\(--navy-100\)[^}]*inset 4px/.test(css), 'unread rows have a stronger color than the read rows');

const E = (id, o = {}) => ({ id: String(id), direction: 'in', gmailThreadId: `t-${id}`, mailboxEmail: 'me@clatitle.com', fromEmail: 'a@example.test', fromName: 'Ann', toEmails: ['me@clatitle.com'], ccEmails: [], subject: `Subject ${id}`, snippet: 'hello', sentAt: `2026-12-0${id}T10:00:00Z`, attachmentNames: [], ...o });
const api = { getGmailStatus: async () => ({ available: true, connected: true, mailbox: 'me@clatitle.com' }), listDealEmails: async () => [E(1), E(2, { direction: 'out' }), E(3)],
  emailReadCursor: async () => ({ readAt: '' }), emailReadIds: async () => ['3'], listFileOutbox: async () => [] };
const page = await renderEmail({ api, deal: { id: 'd1', fileNumber: 'MD-26-1' }, user: { id: 'u1', role: 'Processor' }, refresh() {} });
const b = toText(page.body);
ok((b.match(/data-mail-unread-tag/g) || []).length === 2, 'two of three rows are unread and show the Unread word (the opened one does not)');
ok(b.includes('value="unread"') && b.includes('value="in"') && b.includes('value="out"') && b.includes('value="all"'), 'All, Unread, Received and Sent are all there');
console.log(fail ? `mf-101: ${fail} failed` : 'mf-101: passed');
if (fail) process.exit(1);
