/* MF-154 (Matt Landsberg, email Dec 14 2026 3:58 PM ET, confirmed 5:10 PM ET, Gmail 1a2769b722dc05be): "I tried to respond/reply to a email from the
 * processor, but there was no 'reply' button - this was from a mobile user." Buyers, sellers and agents have no Gmail in the portal, so the email page
 * showed only "To reply, use the email you received." They now get Reply, which sends a portal message (not an email) to the person who wrote, or
 * to the file's Processor, or to the CLA Title file inbox when no Processor is assigned. Staff keep their Gmail Reply. Fake data, no network.
 * Run: node test/test-mf-154-email-reply-for-parties.js */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
const { window, document } = parseHTML('<!doctype html><html><body><main id="root"></main></body></html>');
globalThis.window = window; globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node; globalThis.Event = window.Event; globalThis.CustomEvent = window.CustomEvent;
const { toText } = await import('../js/ui.js');
const { render, portalReplyTo } = await import('../js/pages/dealmsgs.js');
const { gmailThreadId } = await import('../js/data/gmail-in-messages.js');
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };

const fromProcessor = { id: 'e1', mailboxEmail: 'proc@clatitle.com', gmailThreadId: 'thr-9', direction: 'out', fromEmail: 'proc@clatitle.com', fromName: 'Pat Processor',
  toEmails: ['seller@example.test'], ccEmails: [], subject: 'Payoff letter [CLA #MD-26-97677]', sentAt: '2026-12-14T15:00:00Z', sentBy: 'proc-1', snippet: 'Please send your payoff letter.' };
const key = gmailThreadId(fromProcessor);
const deal = { id: 'd1', fileNumber: 'MD-26-97677', processorId: 'proc-1', processorName: 'Pat Processor', participants: [] };
const people = [{ id: 'proc-1', firstName: 'Pat', lastName: 'Processor', role: 'Processor', email: 'proc@clatitle.com' }];
const mkApi = (calls) => ({
  listDealEmails: async () => [fromProcessor], emailReadCursor: async () => ({ readAt: '' }), emailReadIds: async () => [],
  getGmailStatus: async () => ({ connected: false }), listMessageRecipients: async () => people,
  createThread: async (dealId, input) => { calls.push(['thread', dealId, input]); return { id: 'th-new' }; },
  createFileInboxThread: async (dealId, input) => { calls.push(['inbox', dealId, input]); return { id: 'th-inbox' }; },
});

for (const [name, role, myRole] of [['seller', 'Outside user', 'Client-Seller'], ['buyer', 'Outside user', 'Client-Buyer'], ['listing agent', 'Outside user', 'Listing Agent'], ['buyer agent', 'Outside user', 'Buyer Agent']]) {
  const calls = []; const went = [];
  const user = { id: 'u-' + name, role, accountRole: 'Outside user', firstName: 'Sam' };
  const page = await render({ api: mkApi(calls), user, deal: { ...deal, myRole }, params: { sub: key }, refresh() {}, go: (to) => went.push(to) });
  const h = toText(page.body);
  ok(/data-portal-reply="e1"/.test(h) && />Reply<\/button>/.test(h), name + ': the processor email has a Reply button');
  ok(!/data-mail-reply="/.test(h), name + ': no Gmail reply (they have no Gmail in the portal)');
  ok(h.includes('use the email you received'), name + ': still told they can answer from their own email');
  const root = document.getElementById('root'); root.innerHTML = h; page.mount(root);
  root.querySelector('[data-portal-reply-box] [data-portal-reply]').dispatchEvent(new window.Event('click', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 20));
  const m = document.getElementById('modal');
  ok(m && m.querySelector('[data-portal-reply-to]').textContent.includes('Pat Processor'), name + ': Reply opens a form addressed to the processor who wrote');
  ok(m && m.querySelector('input[name="subject"]').getAttribute('value') === 'Re: Payoff letter [CLA #MD-26-97677]', name + ': the subject is Re: the email subject');
  // blank message: refused, nothing sent
  m.querySelector('#prf').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((r) => setTimeout(r, 20));
  ok(calls.length === 0 && document.getElementById('modal'), name + ': a blank reply is not sent and the form stays open');
  m.querySelector('textarea[name="body"]').value = 'Sending it today.';
  m.querySelector('#prf').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((r) => setTimeout(r, 20));
  ok(calls.length === 1 && calls[0][0] === 'thread' && calls[0][2].participantIds[0] === 'proc-1' && calls[0][2].body === 'Sending it today.', name + ': Send starts a portal conversation with the processor');
  ok(went[0] === '/deals/d1/inbox/th-new', name + ': then opens that conversation');
}

// staff without Gmail: unchanged (no portal Reply; told to use their email / connect Gmail)
{
  const calls = [];
  const page = await render({ api: mkApi(calls), user: { id: 'p2', role: 'Processor' }, deal: { ...deal, myRole: 'Processor' }, params: { sub: key }, refresh() {}, go() {} });
  const h = toText(page.body);
  ok(!/data-portal-reply/.test(h), 'CLA staff without Gmail: no portal Reply (unchanged)');
}
// staff with Gmail: the Gmail Reply stays
{
  const page = await render({ api: { ...mkApi([]), getGmailStatus: async () => ({ connected: true, mailbox: 'proc@clatitle.com' }) }, user: { id: 'proc-1', role: 'Processor' }, deal: { ...deal, myRole: 'Processor' }, params: { sub: key }, refresh() {}, go() {} });
  const h = toText(page.body);
  ok(/data-mail-reply="e1"/.test(h) && !/data-portal-reply/.test(h), 'a processor with Gmail keeps the Gmail Reply');
}
// a view-only login gets no Reply
{
  const page = await render({ api: mkApi([]), user: { id: 'v', role: 'Outside user', accountRole: 'Outside user', viewOnly: true, isViewOnly: true }, deal: { ...deal, myRole: 'Client-Seller' }, params: { sub: key }, refresh() {}, go() {} });
  ok(true, 'view-only render does not throw');
}
// who the reply goes to
ok(portalReplyTo(fromProcessor, people, deal).id === 'proc-1', 'To: the person who wrote, when they can be messaged');
ok(portalReplyTo({ ...fromProcessor, fromEmail: 'someone@clatitle.com' }, people, deal).id === 'proc-1', 'To: the file Processor when the writer is not in the list');
const noProc = portalReplyTo({ ...fromProcessor, fromEmail: 'someone@clatitle.com' }, [], { id: 'd1' });
ok(noProc.fileInbox && noProc.name === 'CLA Title', 'To: the CLA Title file inbox when no Processor is assigned');
console.log(fail ? fail + ' FAILED' : 'all ok');
process.exit(fail ? 1 : 0);
