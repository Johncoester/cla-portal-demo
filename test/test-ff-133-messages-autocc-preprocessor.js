/* FF-133 (Francis Santos, Processor, Dec 17 2026 12:43 PM ET, Gmail 1a2851a79cc9e12d; confirmed with answers Dec 17 1:27 PM ET,
   Gmail 1a28542a12042a09): when a buyer, seller or agent starts a conversation in Messages, the file's Preprocessor is CC'd automatically
   (no CC picker). The Start a conversation window says so, and the Preprocessor is really on the conversation, so they see it, can reply,
   and get the new-conversation / new-message notifications.
   Mock data only. The database half is supabase/migrations/20261217152000_ff133_messages_autocc_preprocessor.sql. */
import { readFileSync } from 'node:fs';
import { createMockAdapter, STORAGE_KEY } from '../js/data/mock-adapter.js';
import { conversationCcPreprocessor, preprocessorNameFrom } from '../js/pages/dealmsgs.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// ---- the window: CC line rules ----
const base = { processorId: 'u-proc', preprocessorUserId: 'u-preproc', preprocessorName: 'Pat Preprocessor' };
for (const role of ['Client-Buyer', 'Client-Seller', 'Buyer Agent', 'Listing Agent', 'Buyer Agent TC', 'Listing Agent TC']) {
  const cc = conversationCcPreprocessor({ ...base, myRole: role });
  ok(cc && cc.id === 'u-preproc' && cc.name === 'Pat Preprocessor', role + ': the window names the Preprocessor as CC');
}
ok(conversationCcPreprocessor({ ...base, myRole: 'Client-Buyer', preprocessorUserId: null, preprocessorName: '' }) === null, 'no Preprocessor assigned: no CC line');
ok(conversationCcPreprocessor({ ...base, myRole: 'Client-Seller', preprocessorUserId: 'u-proc' }) === null, 'Preprocessor is the same person as the Processor: no CC line (no duplicate)');
ok(conversationCcPreprocessor({ ...base, myRole: 'Client-Buyer', processorId: null }) === null, 'no Processor yet (file inbox, MF-111): no CC line');
ok(conversationCcPreprocessor({ ...base, myRole: 'Processor' }) === null && conversationCcPreprocessor({ ...base, myRole: 'Transaction Coordinator' }) === null, 'CLA staff windows are unchanged');
ok(conversationCcPreprocessor({ ...base, myRole: 'Outside user', myRoles: ['Client-Buyer'] })?.id === 'u-preproc', 'file role from myRoles counts too');
const page = read('js/pages/dealmsgs.js');
ok(page.includes('data-conversation-cc-preprocessor') && page.includes('${processorTo}${ccLine}${inboxPick}${picker}'), 'the Start a conversation window shows the CC line under the To line');
ok(!/name="cc"/.test(page), 'no CC picker is added');

// ---- the mock database: delivery ----
const store = mem();
let api; api = createMockAdapter({ storage: store, sessionStorage: mem() });
const setPre = (v) => { const d = JSON.parse(store.getItem(STORAGE_KEY)); d.deals.find((x) => x.id === 'deal-1').preprocessorUserId = v; store.setItem(STORAGE_KEY, JSON.stringify(d)); api = createMockAdapter({ storage: store, sessionStorage: mem() }); };
const as = async (id) => { await api.signInDev(id); return api.getSession(); };
const notes = async (id, threadId) => { await as(id); const list = await api.listNotifications({ limit: 100 }); return (list.items || list).filter((n) => n.kind === 'message' && String(n.link || '').endsWith('/' + threadId)).length; };

await as('u-proc');
const d1 = await api.getDeal('deal-1');
ok(d1.preprocessorUserId === 'u-preproc' && d1.processorId === 'u-proc', 'deal-1 has a Processor and a different Preprocessor');

const started = {};
for (const [id, role] of [['u-buyer', 'buyer'], ['u-seller', 'seller'], ['u-bagent', 'buyer agent'], ['u-lagent', 'listing agent']]) {
  await as(id);
  const deal = await api.getDeal('deal-1');
  if (role === 'buyer' || role === 'seller') ok(conversationCcPreprocessor(deal)?.name === 'Pat Preprocessor', role + ' sees the Preprocessor name on the file (CC line can be drawn)');
  const t = await api.createThread('deal-1', { subject: 'Question from the ' + role, participantIds: ['u-proc'], body: 'Hello CLA' });
  started[role] = t.id;
  ok(t.participantIds.includes('u-preproc') && t.participantIds.filter((x) => x === 'u-preproc').length === 1, role + ' starts a conversation: the Preprocessor is added once');
  ok(t.participantIds.includes('u-proc') && t.participantIds.includes(id), role + ': the Processor and the sender are still on it');
}

await as('u-preproc');
const seen = (await api.listThreads('deal-1')).map((t) => t.id);
ok(Object.values(started).every((id) => seen.includes(id)), 'the Preprocessor sees all four conversations in the file list');
for (const [role, id] of Object.entries(started)) ok((await notes('u-preproc', id)) >= 1, 'the Preprocessor is notified of the new conversation from the ' + role);
await as('u-preproc');
const reply = await api.postMessage(started.buyer, 'Thanks, we will check.');
ok(reply && reply.threadId === started.buyer, 'the Preprocessor can reply in the buyer conversation');
ok((await notes('u-buyer', started.buyer)) >= 1, 'the buyer is notified of the Preprocessor reply');

const before = await notes('u-preproc', started.buyer);
await as('u-buyer'); await api.postMessage(started.buyer, 'One more question');
ok((await notes('u-preproc', started.buyer)) > before, 'a later reply from the buyer notifies the Preprocessor');

await as('u-bagent');
const tAgent = await api.createThread('deal-1', { subject: 'Agent to buyer', participantIds: ['u-buyer'], body: 'Hi' });
ok(tAgent.participantIds.includes('u-preproc'), 'a buyer agent writing to the buyer still has the Preprocessor copied');

await as('u-proc');
const tStaff = await api.createThread('deal-1', { subject: 'Processor to buyer', participantIds: ['u-buyer'], body: 'Hi' });
ok(!tStaff.participantIds.includes('u-preproc'), 'a conversation started by the Processor does not add the Preprocessor');

await as('u-bagent');
const tPick = await api.createThread('deal-1', { subject: 'Agent to Preprocessor', participantIds: ['u-preproc'], body: 'Hi' });
ok(tPick.participantIds.filter((x) => x === 'u-preproc').length === 1, 'an agent who picks the Preprocessor does not add them twice');

setPre('u-proc');   // the order screen will not pick the Processor as Preprocessor, so set it directly in the fake data
await as('u-buyer');
const tSame = await api.createThread('deal-1', { subject: 'Same person', participantIds: ['u-proc'], body: 'Hi' });
ok(tSame.participantIds.slice().sort().join(',') === 'u-buyer,u-proc', 'Preprocessor = Processor: participants are just buyer and Processor (' + tSame.participantIds.join(',') + ')');

// no Preprocessor assigned: deal-4 has none
await as('u-proc');
ok(!(await api.getDeal('deal-4')).preprocessorUserId, 'deal-4 has no Preprocessor');
await as('u-selfrep');
ok(conversationCcPreprocessor(await api.getDeal('deal-4')) === null, 'buyer on a file with no Preprocessor: no CC line');
const tNone = await api.createThread('deal-4', { subject: 'No preprocessor', participantIds: [(await api.getDeal('deal-4')).processorId], body: 'Hi' });
ok(!tNone.participantIds.includes('u-preproc') && tNone.participantIds.length === 2, 'buyer on a file with no Preprocessor: only the sender and the Processor (' + tNone.participantIds.join(',') + ')');

// ---- FF-133 follow-up (Dec 18 2026): the CC line showed "CC Preprocessor (Preprocessor)" for Demo Buyer (Casey Buyer) on DEMO-100 ----
// Root cause: buyers, sellers and agents cannot read CLA staff profile rows unless that staff member is also a contact on the file
// (profiles_select -> private.shares_deal_with). On hosted TEST the Preprocessor is never a contact on the file, so the file read leaves
// deal.preprocessorName blank for these roles and the CC line fell back to the word "Preprocessor". The Overview still shows the name because
// it reads public.file_cla_team. The window now fills the missing name from the agent recipient list or the file's CLA team.
const blank = { processorId: 'u-proc', preprocessorUserId: 'u-preproc', preprocessorName: '' };
for (const role of ['Client-Buyer', 'Client-Seller', 'Buyer Agent', 'Listing Agent', 'Buyer Agent TC', 'Listing Agent TC']) {
  ok(conversationCcPreprocessor({ ...blank, myRole: role })?.name === 'Preprocessor', role + ': with the name hidden by profiles RLS, the file alone only gives the fallback word');
}
const team = [{ profileId: 'u-proc', firstName: 'Pat', lastName: 'Processor', teamRole: 'processor' }, { profileId: 'u-preproc', firstName: 'Riley', lastName: 'Demo', teamRole: 'preprocessor' }];
ok(preprocessorNameFrom({ ...blank, myRole: 'Client-Buyer' }, [], team) === 'Riley Demo', 'buyer: the name comes from the file CLA team (file_cla_team)');
ok(preprocessorNameFrom({ ...blank, myRole: 'Client-Seller' }, [{ id: 'u-proc', firstName: 'Pat', lastName: 'Processor' }], team) === 'Riley Demo', 'seller: recipient list without the Preprocessor, the CLA team still names them');
const agentPeople = [{ id: 'u-proc', firstName: 'Pat', lastName: 'Processor', role: 'Pat Processor (Processor)' }, { id: 'u-preproc', firstName: 'Ellen', lastName: 'Ahern', role: 'Ellen Ahern (Preprocessor)' }];
ok(preprocessorNameFrom({ ...blank, myRole: 'Buyer Agent' }, agentPeople, []) === 'Ellen Ahern', 'agent: the name comes from the recipient list already read for the To picker');
ok(preprocessorNameFrom({ ...blank, myRole: 'Listing Agent' }, agentPeople, team) === 'Ellen Ahern', 'agent: recipient list first');
ok(preprocessorNameFrom({ ...blank, myRole: 'Client-Buyer' }, [], [{ profileId: 'u-other', firstName: 'Someone', lastName: 'Else', teamRole: 'preprocessor' }]) === '', 'a different person on the team is not used');
ok(preprocessorNameFrom({ ...blank, myRole: 'Client-Buyer' }, [], []) === '', 'no name available: stays blank (the CC line keeps "Preprocessor")');
ok(preprocessorNameFrom({ ...blank, preprocessorUserId: null }, agentPeople, team) === '', 'no Preprocessor assigned: no name');
ok(/let ccPre = conversationCcPreprocessor\(deal\);/.test(page) && /if \(ccPre && ccPre\.name === 'Preprocessor' && !String\(deal\.preprocessorName \|\| ''\)\.trim\(\)\)/.test(page)
  && /api\.listFileClaTeam\(deal\.id\)/.test(page) && /if \(name\) ccPre = \{ \.\.\.ccPre, name \};/.test(page), 'the Start a conversation window fills a missing Preprocessor name only when it is missing');
ok(page.indexOf('const people = toField.mode') < page.indexOf('preprocessorNameFrom(deal, people, team)'), 'the recipient list is read before the name lookup, so agents need no extra call');

const mig = read('supabase/migrations/20261217152000_ff133_messages_autocc_preprocessor.sql');
ok(/before insert on public\.messages/.test(mig) && /insert into public\.thread_participants/.test(mig) && /security definer/.test(mig), 'the migration adds the Preprocessor to the conversation in the database');
ok(/drop trigger if exists ff133_cc_preprocessor/.test(read('supabase/rollbacks/20261217152000_ff133_messages_autocc_preprocessor.sql')), 'the rollback removes the trigger');

console.log(fail ? 'ff-133: ' + fail + ' failed' : 'ff-133: passed');
if (fail) process.exit(1);
