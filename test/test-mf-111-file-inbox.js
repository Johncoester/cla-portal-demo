/* MF-111 (Matt Perez, Dec 2 2026; confirmed 11:20 AM ET Gmail 1a2378f2929feda0, answer 12:23 PM ET Gmail 1a237c8bc03146e6):
   a buyer, seller, buyer agent or listing agent can message CLA Title on a file with no Processor yet. The message lives on the file
   (a general file inbox), not with one person. Once a Processor is assigned they see the same conversation.
   Mock data only; the database half is test-mf-111-file-inbox-sql.sh. */
import { readFileSync } from 'node:fs';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { startConversationTo } from '../js/pages/dealmsgs.js';
import { shapePortalThreads, withFileInbox } from '../js/data/portal-threads.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const rejects = async (fn, re, m) => { try { await fn(); ok(false, m + ' (no error)'); } catch (e) { ok(re.test(e.message), m + ' -> ' + e.message); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// the Start conversation window
const buyerNone = startConversationTo({ myRole: 'Client-Buyer', processorId: '', processorName: '' });
ok(buyerNone.mode === 'processor' && buyerNone.fileInbox === true, 'a buyer on a file with no Processor writes to the file inbox');
ok(startConversationTo({ myRole: 'Client-Seller', processorId: '' }).fileInbox === true, 'a seller too');
ok(startConversationTo({ myRole: 'Buyer Agent', processorId: '' }).fileInbox === true && startConversationTo({ myRole: 'Buyer Agent', processorId: '' }).mode === 'picker', 'a buyer agent keeps the picker and also gets the inbox choice');
ok(startConversationTo({ myRole: 'Listing Agent', processorId: '' }).fileInbox === true, 'a listing agent too');
ok(startConversationTo({ myRole: 'Client-Buyer', processorId: 'u-proc', processorName: 'Pat' }).fileInbox === false && startConversationTo({ myRole: 'Listing Agent', processorId: 'u-proc' }).fileInbox === false, 'nothing changes once a Processor is assigned');
ok(startConversationTo({ myRole: 'Processor', processorId: '' }).fileInbox === false && startConversationTo({ myRole: 'Transaction Coordinator', processorId: '' }).fileInbox === false, 'CLA staff keep the To picker only');

// the list and thread view show who it went to
const th = { id: 't1', subject: 'Closing question', fileInbox: true };
const shaped = shapePortalThreads({ threads: [th], messages: [{ id: 'm1', threadId: 't1', authorId: 'b', body: 'Hi', createdAt: '2026-12-02T10:00:00Z' }], participants: [{ threadId: 't1', profileId: 'b', lastReadAt: '2026-12-02T10:00:00Z' }], profiles: [{ id: 'b', firstName: 'Ben', lastName: 'Buyer', role: 'Outside user' }], userId: 'b' })[0];
ok(shaped.participants.map((p) => `${p.name} (${p.role})`).join(' | ') === 'Ben Buyer (Outside user) | CLA Title (file inbox)', 'the sender sees "CLA Title (file inbox)" on it');
ok(shaped.participantIds.join() === 'b' && shaped.unread === 0, 'the real participant list and unread count are unchanged');
ok(withFileInbox(th, [{ id: 'b' }, { id: 'p' }]).length === 2 && withFileInbox({ id: 'x' }, [{ id: 'b' }]).length === 1, 'once staff are on it, or for an ordinary conversation, nothing is added');

// the mock database: same rules as the SQL
const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
const as = async (id) => { await api.signInDev(id); return api.getSession(); };
await as('u-proc');
await api.updateDeal('deal-2', { processorId: null });
ok(!(await api.getDeal('deal-2')).processorId, 'test file deal-2 has no Processor');

await as('u-buyer');
const t = await api.createFileInboxThread('deal-2', { subject: 'My closing', body: 'When is my closing?' });
ok(t.fileInbox === true && t.participantIds.length === 1, 'a buyer starts a file inbox conversation with only themselves on it');
for (const [id, role] of [['u-seller', 'seller'], ['u-bagent', 'buyer agent'], ['u-lagent', 'listing agent']]) {
  await as(id);
  ok((await api.listThreads('deal-2')).every((x) => x.id !== t.id), `the ${role} cannot see the buyer's conversation`);
  await rejects(() => api.getThread(t.id), /not found/i, `the ${role} cannot open it`);
}
await as('u-seller'); const ts = await api.createFileInboxThread('deal-2', { subject: 'Seller question', body: 'Hello CLA' });
await as('u-bagent'); await api.createFileInboxThread('deal-2', { subject: 'Agent question', body: 'Hello CLA' });
await as('u-lagent'); await api.createFileInboxThread('deal-2', { subject: 'Listing question', body: 'Hello CLA' });
await as('u-buyer'); ok((await api.listThreads('deal-2')).filter((x) => x.fileInbox).length === 1, 'the buyer still sees only their own');
await rejects(() => api.createFileInboxThread('deal-2', { subject: 'x', body: '   ' }), /Write a message first/, 'a blank message is refused in plain words');

for (const [id, role] of [['u-proc', 'Processor'], ['u-preproc', 'Preprocessor'], ['u-tc', 'Transaction Coordinator']]) {
  await as(id);
  ok((await api.listThreads('deal-2')).filter((x) => x.fileInbox).length === 4, `${role} sees all four file inbox conversations`);
}
await as('u-sp'); ok((await api.listThreads('deal-2')).filter((x) => x.fileInbox).length === 0, 'a Sales Person still reads only conversations they are on');

// who may start one
await as('u-proc'); await rejects(() => api.createFileInboxThread('deal-2', { subject: 'x', body: 'y' }), /pick who to message/, 'CLA staff use the To list');
await as('u-buyer'); await rejects(() => api.createFileInboxThread('deal-1', { subject: 'x', body: 'y' }), /Processor/, 'refused on a file that already has a Processor');
await as('u-multi'); await rejects(() => api.createFileInboxThread('deal-3', { subject: 'x', body: 'y' }), /not on this order|not found|Processor/i, 'refused on a file the person is not on');

// staff reply, then the Processor is assigned
await as('u-tc');
const detail = await api.getThreadDetail(t.id);
ok(detail.fileInbox === true && !detail.participantIds.includes('u-tc'), 'staff open it without being on it');
await api.sendMessage({ threadId: t.id, bodyHtml: '<p>Friday at 2.</p>', files: [] });
ok((await api.getThread(t.id)).participantIds.includes('u-tc'), 'the first staff reply puts them on the conversation');
await as('u-buyer');
ok((await api.getThread(t.id)).messages.length === 2, 'the buyer sees the reply in the same conversation');
await as('u-proc');
await api.updateDeal('deal-2', { processorId: 'u-proc' });
const after = (await api.listThreads('deal-2')).filter((x) => x.fileInbox);
ok(after.length === 4 && after.every((x) => x.participantIds.includes('u-proc')), 'the assigned Processor is on all four file inbox conversations');
ok(after.find((x) => x.id === t.id).count === 2 && (await api.getThread(t.id)).messages.length === 2 && after.find((x) => x.id === ts.id).unread === 1, 'nothing was lost, and it is unread for the Processor');
await as('u-buyer');
await rejects(() => api.createFileInboxThread('deal-2', { subject: 'x', body: 'y' }), /now has a Processor/, 'a new one is refused once a Processor is assigned');

// the page and adapters
const page = read('js/pages/dealmsgs.js'); const sb = read('js/data/supabase-adapter.js');
ok(page.includes('data-file-inbox-note') && page.includes('data-file-inbox-option') && page.includes('api.createFileInboxThread'), 'the window shows the inbox note and sends through createFileInboxThread');
ok(!/toField\.missing \? raw\('disabled'\)/.test(page), 'Send is no longer disabled when the file has no Processor');
ok(sb.includes("sb.rpc('create_file_inbox_thread'") && sb.includes("sb.rpc('join_file_inbox_thread'"), 'the hosted adapter calls the two new functions');
ok(!/select\('file_inbox'\)[^;]*thread_participants/.test(sb) && sb.includes(".select('file_inbox')"), 'the hosted adapter reads file_inbox only when staff are not on the conversation (no extra call for anyone else)');
console.log(fail ? `mf-111: ${fail} failed` : 'mf-111: passed');
if (fail) process.exit(1);
