/* FF-137 (Francis Santos, Dec 21 2026; Gmail 1a29a1dc074a6c06, confirmed option B in Gmail 1a29ae7aaf913580):
   Buyer and Seller > Messages (Conversations) > Start a conversation: a checkbox lets them choose whether to include the file's assigned
   Preprocessor (ticked to begin with), and the helper line mentions the Preprocessor. Unticked really leaves the Preprocessor out, even though
   FF-133 adds the Preprocessor in the database. Agents and staff are unchanged.
   Mock data only. The database half is supabase/migrations/20261221170000_ff137_preprocessor_choice.sql. */
import { readFileSync } from 'node:fs';
import { createMockAdapter, STORAGE_KEY } from '../js/data/mock-adapter.js';
import { clientPreprocessorChoice, conversationCcPreprocessor, FF137_HELPER } from '../js/pages/dealmsgs.js';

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
ok(FF137_HELPER === 'This conversation is sent to the Processor on this file, and you can also include the assigned Preprocessor.', 'the new helper line keeps the old text and adds the Preprocessor');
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
const mig = read('supabase/migrations/20261221170000_ff137_preprocessor_choice.sql');
ok(/create table if not exists private\.ff137_skip_preprocessor_cc/.test(mig) && /create or replace function public\.create_thread_without_preprocessor/.test(mig), 'the database file adds the skip table and the new function');
ok(/if exists \(select 1 from private\.ff137_skip_preprocessor_cc s where s\.thread_id = new\.thread_id\) then return new; end if;/.test(mig), 'the FF-133 trigger skips the Preprocessor for a conversation started without them');
ok(!/create or replace function (public\.create_thread|private\.rpc_create_thread)\(/.test(mig), 'the existing create_thread is not changed');
ok(/grant execute on function public\.create_thread_without_preprocessor\(uuid, text, uuid\[\], text\) to authenticated;/.test(mig) && /revoke all on function public\.create_thread_without_preprocessor\(uuid, text, uuid\[\], text\) from public, anon;/.test(mig), 'only signed-in users can call the new function');

console.log(fail ? 'ff-137: ' + fail + ' failed' : 'ff-137: passed');
if (fail) process.exit(1);
