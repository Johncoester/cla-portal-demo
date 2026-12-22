/* FF-137 (Francis Santos, Dec 21 2026; Gmail 1a29a1dc074a6c06, confirmed option B in Gmail 1a29ae7aaf913580):
   Buyer and Seller > Messages (Conversations) > Start a conversation: a checkbox lets them choose whether to include the file's assigned
   Preprocessor (ticked to begin with), and the helper line mentions the Preprocessor. Unticked really leaves the Preprocessor out, even though
   FF-133 adds the Preprocessor in the database. Agents and staff are unchanged.
   Revised for Francis's decision, Dec 22 2026 1:23 PM ET (Gmail 1a29efef24648e16): option B with one adjustment. The box is labelled
   "Also notify <Preprocessor name> (Preprocessor)" and only controls who is notified; Preprocessors can still read every file conversation,
   and a Preprocessor can reply in any file conversation they can read, even when not on it. Assumption: replying adds them to the conversation.
   Mock data only. The database half is supabase/migrations/20261222193000_ff137_preprocessor_choice.sql. */
import { readFileSync } from 'node:fs';
import { createMockAdapter, STORAGE_KEY } from '../js/data/mock-adapter.js';
import { clientPreprocessorChoice, conversationCcPreprocessor, FF137_HELPER, preprocessorCanReply } from '../js/pages/dealmsgs.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const page = read('js/pages/dealmsgs.js');

// ---- who gets the checkbox ----
const base = { processorId: 'u-proc', preprocessorUserId: 'u-preproc', preprocessorName: 'Pat Preprocessor' };
for (const role of ['Client-Buyer', 'Client-Seller']) {
  ok(clientPreprocessorChoice({ ...base, myRole: role }) === true, role + ' with an assigned Preprocessor: the checkbox is offered');
  ok(clientPreprocessorChoice({ ...base, myRole: role, preprocessorUserId: null, preprocessorName: '' }) === false, role + ' with no Preprocessor assigned: no checkbox');
  ok(clientPreprocessorChoice({ ...base, myRole: role, preprocessorUserId: 'u-proc' }) === false, role + ' when the Preprocessor is the Processor: no checkbox');
  ok(clientPreprocessorChoice({ ...base, myRole: role, processorId: null }) === false, role + ' on a file with no Processor yet (file inbox): no checkbox');
}
for (const role of ['Buyer Agent', 'Listing Agent', 'Buyer Agent TC', 'Listing Agent TC', 'Processor', 'Preprocessor', 'Transaction Coordinator', 'Admin', 'Sales Person']) {
  ok(clientPreprocessorChoice({ ...base, myRole: role }) === false, role + ': no checkbox (unchanged)');
}
ok(conversationCcPreprocessor({ ...base, myRole: 'Buyer Agent' })?.id === 'u-preproc', 'agents still get the FF-133 CC line');

// ---- the window ----
ok(page.includes('data-conversation-preprocessor-choice') && /<input type="checkbox" name="includePreprocessor" value="1" checked>/.test(page), 'the checkbox is drawn and is ticked to begin with');
ok(page.includes('const ccLine = preChoice ? html`<fieldset') && page.includes(': ccPre ? html`<p class="span2" data-conversation-cc-preprocessor>'), 'buyers and sellers get the checkbox; the FF-133 CC line stays for agents');
ok(FF137_HELPER === 'This conversation is sent to the Processor on this file. The Preprocessor can still read it; tick the box to also notify them.', 'the helper line says the box controls notifying, and that the Preprocessor can still read');
ok(!/include/i.test(FF137_HELPER) && !/hidden|left out|cannot see/i.test(FF137_HELPER), 'the helper line does not suggest the conversation is hidden from the Preprocessor');
ok(page.includes('<legend>Also notify</legend>') && !page.includes('<legend>Also include</legend>'), 'the checkbox is labelled "Also notify <Preprocessor name> (Preprocessor)"');
ok(page.includes("(toField.fileInbox ? 'This conversation is sent to the CLA Title inbox for this file.' : (preChoice ? FF137_HELPER : 'This conversation is sent to the Processor on this file.'))"), 'helper line: Preprocessor wording only when the checkbox is shown; file inbox and no-Preprocessor wording unchanged');
ok(page.includes("const skipPre = preChoice && !f.get('includePreprocessor');") && page.includes("? await api.createThreadWithoutPreprocessor(deal.id, { subject: f.get('subject'), participantIds: [toField.id], body: f.get('body') })"), 'unticking the checkbox starts the conversation without the Preprocessor; ticked uses createThread as before');
ok(read('js/data/supabase-adapter.js').includes("sb.rpc('create_thread_without_preprocessor'"), 'the Supabase adapter calls the new database function');

// ---- the mock database ----
const store = mem();
let api = createMockAdapter({ storage: store, sessionStorage: mem() });
const setPre = (dealId, v) => { const d = JSON.parse(store.getItem(STORAGE_KEY)); d.deals.find((x) => x.id === dealId).preprocessorUserId = v; store.setItem(STORAGE_KEY, JSON.stringify(d)); api = createMockAdapter({ storage: store, sessionStorage: mem() }); };
const as = async (id) => { await api.signInDev(id); return api.getSession(); };
const parts = (t) => t.participantIds.slice().sort().join(',');

for (const [id, role] of [['u-buyer', 'buyer'], ['u-seller', 'seller']]) {
  await as(id);
  const deal = await api.getDeal('deal-1');
  ok(clientPreprocessorChoice(deal) === true, role + ' on deal-1 sees the checkbox');
  const on = await api.createThread('deal-1', { subject: 'Ticked ' + role, participantIds: [deal.processorId], body: 'Hello' });
  ok(on.participantIds.includes('u-preproc'), role + ', checkbox ticked: the Preprocessor is included (' + parts(on) + ')');
  const off = await api.createThreadWithoutPreprocessor('deal-1', { subject: 'Unticked ' + role, participantIds: [deal.processorId], body: 'Hello' });
  ok(!off.participantIds.includes('u-preproc') && off.participantIds.includes('u-proc') && off.participantIds.includes(id) && off.participantIds.length === 2, role + ', checkbox unticked: only the ' + role + ' and the Processor (' + parts(off) + ')');
  const th = await api.getThread(off.id);
  ok(th && th.messages.length === 1, role + ', unticked: the first message is saved');
}

for (const [id, role, to] of [['u-bagent', 'buyer agent', 'u-proc'], ['u-lagent', 'listing agent', 'u-proc']]) {
  await as(id);
  const t = await api.createThreadWithoutPreprocessor('deal-1', { subject: 'Agent ' + role, participantIds: [to], body: 'Hi' });
  ok(t.participantIds.includes('u-preproc'), role + ': the Preprocessor is still added automatically (FF-133), even if the new call is used');
}
await as('u-proc');
const ts = await api.createThreadWithoutPreprocessor('deal-1', { subject: 'Staff', participantIds: ['u-buyer'], body: 'Hi' });
ok(!ts.participantIds.includes('u-preproc') && ts.participantIds.includes('u-buyer'), 'staff: unchanged');

setPre('deal-1', 'u-proc');
await as('u-buyer');
ok(clientPreprocessorChoice(await api.getDeal('deal-1')) === false, 'Preprocessor = Processor: buyer gets no checkbox');
const same = await api.createThreadWithoutPreprocessor('deal-1', { subject: 'Same', participantIds: ['u-proc'], body: 'Hi' });
ok(parts(same) === 'u-buyer,u-proc', 'Preprocessor = Processor: participants unchanged (' + parts(same) + ')');

await as('u-proc');
ok(!(await api.getDeal('deal-4')).preprocessorUserId, 'deal-4 has no Preprocessor');
await as('u-selfrep');
ok(clientPreprocessorChoice(await api.getDeal('deal-4')) === false, 'buyer on a file with no Preprocessor: no checkbox');
const none = await api.createThreadWithoutPreprocessor('deal-4', { subject: 'None', participantIds: [(await api.getDeal('deal-4')).processorId], body: 'Hi' });
ok(none.participantIds.length === 2 && !none.participantIds.includes('u-preproc'), 'no Preprocessor: only sender and Processor (' + parts(none) + ')');
await as('u-buyer');
let blankErr = '';
try { await api.createThreadWithoutPreprocessor('deal-1', { subject: 'Blank', participantIds: ['u-proc'], body: '   ' }); } catch (e) { blankErr = e.message; }
ok(/Write a message first/.test(blankErr), 'blank message is still refused: ' + blankErr);

// ---- the database file ----
const mig = read('supabase/migrations/20261222193000_ff137_preprocessor_choice.sql');
ok(/create table if not exists private\.ff137_skip_preprocessor_cc/.test(mig) && /create or replace function public\.create_thread_without_preprocessor/.test(mig), 'the database file adds the skip table and the new function');
ok(/if exists \(select 1 from private\.ff137_skip_preprocessor_cc s where s\.thread_id = new\.thread_id\) then return new; end if;/.test(mig), 'the FF-133 trigger skips the Preprocessor for a conversation started without them');
ok(!/create or replace function (public\.create_thread|private\.rpc_create_thread)\(/.test(mig), 'the existing create_thread is not changed');
ok(/grant execute on function public\.create_thread_without_preprocessor\(uuid, text, uuid\[\], text\) to authenticated;/.test(mig) && /revoke all on function public\.create_thread_without_preprocessor\(uuid, text, uuid\[\], text\) from public, anon;/.test(mig), 'only signed-in users can call the new function');

// ---- revised Dec 22 2026: Preprocessors read and reply in every file conversation ----
const store2 = mem();
api = createMockAdapter({ storage: store2, sessionStorage: mem() }); await api.signInDev('u-proc');
const raw2 = () => JSON.parse(store2.getItem(STORAGE_KEY));
const put2 = (d) => { store2.setItem(STORAGE_KEY, JSON.stringify(d)); api = createMockAdapter({ storage: store2, sessionStorage: mem() }); };
{ const d = raw2(); d.profiles.push({ ...d.profiles.find((p) => p.id === 'u-preproc'), id: 'u-preproc2', firstName: 'Pam', lastName: 'Other', email: 'pam.other@example.test' }); put2(d); }
const notesFor = async (id, threadId) => { await as(id); const n = await api.listNotifications(); return (n.items || n || []).filter((z) => String(z.link || '').includes(threadId)).length; };
const partsOf = (threadId) => raw2().threads.find((t) => t.id === threadId).participantIds.slice().sort().join(',');

await as('u-buyer');
const unticked = await api.createThreadWithoutPreprocessor('deal-1', { subject: 'Unticked buyer', participantIds: ['u-proc'], body: 'Question for the processor' });
ok(partsOf(unticked.id) === 'u-buyer,u-proc', 'unticked: only the buyer and the Processor are on it (' + partsOf(unticked.id) + ')');
ok((await notesFor('u-preproc', unticked.id)) === 0, 'unticked: the Preprocessor gets no new-conversation notification');
await as('u-preproc');
const listed = (await api.listThreads('deal-1')).some((t) => t.id === unticked.id);
ok(listed, 'assigned Preprocessor still sees the unticked conversation in the file list (nothing hidden)');
const opened = await api.getThreadDetail(unticked.id);
ok(opened && opened.messages.length === 1, 'assigned Preprocessor can open and read the unticked conversation');
ok(partsOf(unticked.id) === 'u-buyer,u-proc', 'opening it does not add the Preprocessor (' + partsOf(unticked.id) + ')');
await as('u-preproc2');
ok((await api.listThreads('deal-1')).some((t) => t.id === unticked.id) && (await api.getThreadDetail(unticked.id)).messages.length === 1, 'a Preprocessor not assigned to the file can also read it');

await as('u-preproc');
await api.sendMessage({ threadId: unticked.id, bodyHtml: '<p>Covering for the processor</p>', files: [] });
ok(partsOf(unticked.id) === 'u-buyer,u-preproc,u-proc', 'assigned Preprocessor replies in the unticked conversation and is added to it (' + partsOf(unticked.id) + ')');
ok((await api.getThreadDetail(unticked.id)).participants.some((p) => p.id === 'u-preproc'), 'the participant list shows the Preprocessor after the reply');
ok((await notesFor('u-buyer', unticked.id)) >= 1, 'the buyer is notified of the Preprocessor reply');
await as('u-buyer');
await api.sendMessage({ threadId: unticked.id, bodyHtml: '<p>Thanks</p>', files: [] });
ok((await notesFor('u-preproc', unticked.id)) >= 1, 'a later buyer reply notifies the Preprocessor who joined by replying');

await as('u-seller');
const untickedS = await api.createThreadWithoutPreprocessor('deal-1', { subject: 'Unticked seller', participantIds: ['u-proc'], body: 'Seller question' });
await as('u-preproc2');
await api.postMessage(untickedS.id, 'Answer from another Preprocessor');
ok(partsOf(untickedS.id) === 'u-preproc2,u-proc,u-seller', 'an unassigned Preprocessor replies in the unticked seller conversation and is added (' + partsOf(untickedS.id) + ')');

await as('u-proc');
const staffStarted = await api.createThread('deal-1', { subject: 'Processor to seller', participantIds: ['u-seller'], body: 'Hello seller' });
await as('u-preproc');
await api.sendMessage({ threadId: staffStarted.id, bodyHtml: '<p>Preprocessor here</p>', files: [] });
ok(raw2().threads.find((t) => t.id === staffStarted.id).participantIds.includes('u-preproc'), 'Preprocessor replies in a Processor-started conversation they are not on');

await as('u-buyer');
let explicitErr = '';
try { await api.createThreadWithoutPreprocessor('deal-1', { subject: 'Explicit', participantIds: ['u-proc', 'u-preproc'], body: 'Hi' }); } catch (e) { explicitErr = e.message; }
ok(/own side/.test(explicitErr), 'mock: a buyer cannot list the Preprocessor as a recipient at all (' + explicitErr + '); the direct database call is covered on scratch Postgres');
ok(/members := array\(select m from unnest\(members\) m where m <> pre\);/.test(mig), 'database: a buyer or seller who leaves the Preprocessor out cannot add them by listing them (review note)');

// other roles gain nothing: someone who can read but is not on the conversation still cannot reply, and is not added
for (const [id, role] of [['u-tc', 'Transaction Coordinator'], ['u-sp', 'Sales Person'], ['u-team', 'Sales Team'], ['u-bagent', 'Buyer Agent'], ['u-lagent', 'Listing Agent'], ['u-seller', 'Client-Seller']]) {
  await as('u-buyer');
  const t0 = await api.createThreadWithoutPreprocessor('deal-1', { subject: 'No gain ' + role, participantIds: ['u-proc'], body: 'Hi' });
  const before = partsOf(t0.id);
  await as(id);
  let err = '';
  try { await api.sendMessage({ threadId: t0.id, bodyHtml: '<p>me too</p>', files: [] }); } catch (e) { err = e.message; }
  ok(!!err && partsOf(t0.id) === before, role + ' not on the conversation still cannot reply and is not added (' + (err || 'no error') + ')');
  ok(preprocessorCanReply({ role }) === false, role + ': the reply box rule does not apply');
}
ok(preprocessorCanReply({ role: 'Preprocessor' }) === true && preprocessorCanReply({ role: 'Processor' }) === false && preprocessorCanReply(null) === false, 'the reply box rule applies to the Preprocessor role only');
ok(page.includes("|| preprocessorCanReply(user));"), 'the conversation page shows the reply box to a Preprocessor who is not on the conversation');
const supa = read('js/data/supabase-adapter.js');
ok(supa.includes("else if (user.role === 'Preprocessor') preReply = true;") && supa.includes("sb.rpc('preprocessor_reply'"), 'hosted replies by a Preprocessor not on the conversation go through preprocessor_reply');
ok(supa.includes("&& user.role !== 'Preprocessor') throw new Error('You are not part of this conversation.');"), 'hosted: a Preprocessor can open a conversation they can read but are not on');
ok(/create or replace function public\.preprocessor_reply/.test(mig) && /p\.role = 'Preprocessor'/.test(mig) && /not private\.thread_member\(p_thread\)/.test(mig), 'the database reply path is only for the Preprocessor role and only where thread_member lets them read');
ok(!/create policy|alter policy|drop policy/i.test(mig), 'no RLS policy is changed');
ok(/grant execute on function public\.preprocessor_reply\(uuid, text, text\) to authenticated;/.test(mig) && /revoke all on function public\.preprocessor_reply\(uuid, text, text\) from public, anon;/.test(mig), 'only signed-in users can call preprocessor_reply');
const rb = read('supabase/rollbacks/20261222193000_ff137_preprocessor_choice.sql');
ok(rb.includes('drop function if exists public.preprocessor_reply(uuid, text, text);') && rb.includes('drop function if exists private.rpc_preprocessor_reply(uuid, text, text);'), 'the rollback removes the reply path');

console.log(fail ? 'ff-137: ' + fail + ' failed' : 'ff-137: passed');
if (fail) process.exit(1);
