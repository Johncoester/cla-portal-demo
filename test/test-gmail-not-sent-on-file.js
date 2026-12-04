/* GMAIL-ONLY-D (John, chat 9:32 AM Nov 29): a "Not sent" status with the reason on the file, for every role. No hosted project, no secrets. */
import { readFileSync } from 'node:fs';
import { toText } from '../js/ui.js';
import { canSeeFileOutbox, notSentReason, notSentRows, notSentPanel, taskNotSentLine, loadFileOutbox } from '../js/pages/outbox-not-sent.js';
import { render as renderEmail } from '../js/pages/dealemail.js';
import { render as renderMsgs } from '../js/pages/dealmsgs.js';
import { gmailSupabase } from '../js/data/supabase-gmail.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const NOTCONN = "Not sent: Pat Lee's Gmail is not connected to the portal (Profile Setting > Gmail > Connect).";
const rows = [
  { id: 'o1', status: 'failed', statusReason: NOTCONN, toEmail: 'clatestportal+buyer@gmail.com', toName: 'Test Buyer', subject: 'Contract received', createdAt: '2026-11-29T15:00:00Z', processedAt: '2026-11-29T15:01:00Z', taskId: 't1' },
  { id: 'o2', status: 'sent', toEmail: 'clatestportal+agent@gmail.com', subject: 'Welcome', createdAt: '2026-11-29T14:00:00Z', taskId: 't2' },
  { id: 'o3', status: 'blocked', sendBlocked: 'TC-only file: outside parties are not emailed', toEmail: 'clatestportal+seller@gmail.com', subject: 'Title ordered', createdAt: '2026-11-29T13:00:00Z' },
  { id: 'o4', status: 'queued', toEmail: 'clatestportal+lender@gmail.com', subject: 'Queued one', createdAt: '2026-11-29T16:00:00Z' },
  { id: 'o5', status: 'skipped', statusReason: '', toEmail: 'clatestportal+x@gmail.com', subject: 'Skipped one', createdAt: '2026-11-29T12:00:00Z' },
];

// every role: only Admins, Processors, Preprocessors and TCs read the outbox (same as outbox_select RLS); nobody else causes a call
const roles = ['Processor', 'Preprocessor', 'Transaction Coordinator', 'Admin', 'Super admin', 'Sales Person', 'Sales Team', 'Employee', 'Outside user', 'Buyer Agent', 'Listing Agent', 'Client-Buyer', 'Client-Seller', 'Lender', 'HR', 'Accounting'];
const allowed = new Set(['202612040500', '202612040400', Processor', 'Preprocessor', 'Transaction Coordinator', 'Admin', 'Super admin']);
for (const role of roles) ok(canSeeFileOutbox({ role }) === allowed.has(role), `${role}: ${allowed.has(role) ? 'sees' : 'does not see'} Not sent emails`);
ok(canSeeFileOutbox({ role: 'Sales Person', isAdmin: true }) && !canSeeFileOutbox(null), 'admins see it; no user sees nothing');
let calls = 0;
const api = { listDealOutbox: async () => { calls += 1; return rows; } };
for (const role of roles.filter((r) => !allowed.has(r))) await loadFileOutbox(api, { id: 'd1' }, { role });
ok(calls === 0, 'clients, agents and other roles make no outbox call');
ok((await loadFileOutbox(api, { id: 'd1' }, { role: 'Processor' })).length === 5 && calls === 1, 'a processor reads the file outbox once');
ok((await loadFileOutbox({ listDealOutbox: async () => { throw new Error('boom'); } }, { id: 'd1' }, { role: 'Processor' })).length === 0, 'an outbox error never breaks the tab');
ok((await loadFileOutbox({}, { id: 'd1' }, { role: 'Processor' })).length === 0, 'an adapter with no outbox shows nothing');

// what counts as Not sent, and the reason
const ns = notSentRows(rows);
ok(ns.map((o) => o.id).join() === 'o1,o3,o5', 'failed, held and skipped are Not sent, newest first; sent and waiting are not');
ok(notSentReason(rows[0]) === NOTCONN, 'the not-connected reason is shown word for word');
ok(notSentReason(rows[2]).startsWith('Held by the portal: TC-only'), 'a portal hold shows its plain reason');
ok(/Reminder Outbox/.test(notSentReason(rows[4])), 'no reason recorded still gives a plain line');
const panel = toText(notSentPanel(rows));
ok(panel.includes('3 emails on this file were not sent') && panel.includes('Contract received') && panel.includes('Gmail is not connected to the portal (Profile Setting &gt; Gmail &gt; Connect)') && panel.includes('Held by the portal: TC-only'), 'the panel lists each Not sent email with its reason');
ok(!panel.includes('Welcome') && !panel.includes('Queued one'), 'sent and waiting emails are not in the panel');
ok(notSentPanel([rows[1], rows[3]]) === '' && notSentPanel([]) === '', 'nothing failed: no panel');
ok(toText(notSentPanel([rows[0]])).includes('1 email on this file was not sent'), 'one email: singular wording');
const many = Array.from({ length: 8 }, (_, i) => ({ ...rows[0], id: 'm' + i }));
ok(toText(notSentPanel(many)).includes('3 more in the') && (toText(notSentPanel(many)).match(/data-not-sent="/g) || []).length === 5, 'more than 5: five shown and a link to the rest');
ok(/<script/i.test(toText(notSentPanel([{ ...rows[0], subject: '<script>x</script>' }]))) === false, 'subjects are escaped');

// task Remind / history line (for CONNECT-REMIND, PR 454)
ok(toText(taskNotSentLine(rows, 't1')).includes('Not sent') && toText(taskNotSentLine(rows, 't1')).includes('Gmail is not connected'), 'a task whose last email failed shows Not sent with the reason');
ok(taskNotSentLine(rows, 't2') === '' && taskNotSentLine(rows, 'none') === '', 'a task whose last email went shows nothing');
ok(taskNotSentLine([...rows, { id: 'o9', status: 'sent', taskId: 't1', createdAt: '2026-11-29T17:00:00Z' }], 't1') === '', 'a later resend that went clears the task line');

// Email tab: panel for the processor, read in the same parallel batch (no extra wait)
const deal = { id: 'd1', fileNumber: 'MD-26-1', participants: [] };
let started = []; const t0 = Date.now();
const slow = (name, v) => async () => { started.push([name, Date.now() - t0]); await new Promise((r) => setTimeout(r, 60)); return v; };
const emailApi = { getGmailStatus: slow('gmail', { connected: false }), listDealEmails: slow('emails', []), emailReadCursor: slow('cursor', { readAt: '' }), emailReadIds: slow('ids', []), listDealOutbox: slow('outbox', rows) };
const t1 = Date.now();
const ev = await renderEmail({ api: emailApi, deal, user: { id: 'u1', role: 'Processor', firstName: 'Pat', lastName: 'Lee' } });
const took = Date.now() - t1;
const eh = toText(ev.body);
ok(eh.includes('data-not-sent-panel') && eh.includes('Contract received'), 'Email tab: the processor sees Not sent emails with the reason');
ok(took < 160 && started.every(([, ms]) => ms < 40), `Email tab: the outbox read runs alongside the other reads (${took} ms)`);
calls = 0;
const ev2 = await renderEmail({ api: { ...emailApi, listDealOutbox: async () => { calls += 1; return rows; } }, deal, user: { id: 'u2', role: 'Sales Person', firstName: 'S', lastName: 'P' } });
ok(!toText(ev2.body).includes('data-not-sent-panel') && calls === 0, 'Email tab: a sales person (no outbox access) gets no panel and no call');

// Messages tab
const msgApi = { listThreads: async () => [], listDealEmails: async () => [], emailReadCursor: async () => ({ readAt: '' }), emailReadIds: async () => [], getGmailStatus: async () => ({ connected: false }) };
calls = 0;
const mv = await renderMsgs({ api: { ...msgApi, listDealOutbox: async () => { calls += 1; return rows; } }, deal, user: { id: 'u1', role: 'Transaction Coordinator', firstName: 'T', lastName: 'C' }, params: {} });
ok(toText(mv.body).includes('data-not-sent-panel') && calls === 1, 'Messages: a TC sees Not sent emails on the file');
calls = 0;
for (const role of ['Client-Buyer', 'Buyer Agent', 'Listing Agent']) {
  const v = await renderMsgs({ api: { ...msgApi, listDealOutbox: async () => { calls += 1; return rows; } }, deal, user: { id: 'c1', role, firstName: 'C', lastName: 'B' }, params: {} });
  ok(!toText(v.body).includes('data-not-sent-panel'), `Messages: ${role} sees no staff send problems`);
}
ok(calls === 0, 'Messages: outside parties make no outbox call');

// the adapter reads only this file, with an index-backed order and a cap
const src = read('js/data/supabase-gmail.js');
ok(/listDealOutbox\(dealId\)[\s\S]{0,400}from\('outbox'\)[\s\S]{0,300}\.eq\('deal_id', dealId\)\.order\('created_at', \{ ascending: false \}\)\.limit\(100\)/.test(src), 'adapter: one capped read of this file, newest first');
ok(typeof gmailSupabase === 'function' || typeof gmailSupabase === 'object', 'adapter module loads');
ok(!/supabase\/migrations\/.*mf093/.test(read('docs/specs/gmail-only-sender.md')) , 'D adds no migration');
console.log(fail ? `${fail} failed` : 'all passed');
process.exit(fail ? 1 : 0);
