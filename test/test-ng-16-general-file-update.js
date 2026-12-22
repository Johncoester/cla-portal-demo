/* NG-16 (Nathaly Guerrero, Selling Agent UAT Video 04; confirmed Dec 18 2026 8:55 PM ET, Gmail 1a28c0328e171d7a;
 * tracker row 699): the Request Update topic dropdown gets a "General File Update" option. "Note (optional)" stays as it is.
 * The topic list is UPDATE_TOPICS in the portal; the TEST database also limits update_requests.topic with the
 * CHECK constraint update_requests_topic_check, which the NG-16 follow-up migration widens to the same list. Fake data only. */
import { readFileSync } from 'node:fs';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { UPDATE_TOPICS } from '../js/data/agent-portal.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const G = 'General File Update';
const OLD = ["Buyer's agency package", 'Clear to Close', 'Commission info received', 'Confirmation of EMD Received', 'Confirmation of Seller representation', 'Contract Received'];

// 1. the list
ok(UPDATE_TOPICS.includes(G), 'UPDATE_TOPICS has "General File Update"');
ok(OLD.every((t) => UPDATE_TOPICS.includes(t)) && UPDATE_TOPICS.length === OLD.length + 1, 'the six earlier topics are unchanged and only one option was added');
ok(new Set(UPDATE_TOPICS).size === UPDATE_TOPICS.length, 'no topic is listed twice');

// 2. every Request Update form draws its dropdown from that list and keeps "Note (optional)"
const deal = src('js/pages/deal.js'), legacy = src('js/pages/deal-buyer-legacy.js'), client = src('js/pages/client-overview.js');
for (const [name, s] of [['agent / staff File Overview (deal.js)', deal], ['legacy overview (deal-buyer-legacy.js)', legacy]]) {
  ok(s.includes(`data-request-update><label>Request Update<select name="topic" required><option value="">Choose&hellip;</option>${'${options(ov.updateTopics, \'\')}'}</select>`), name + ': Request Update dropdown lists ov.updateTopics');
  ok(s.includes('<label>Note (optional)<input name="note" maxlength="1000"></label>'), name + ': "Note (optional)" is unchanged');
}
ok(client.includes('data-co-ask') && client.includes(`<select name="topic" required><option value="">Choose&hellip;</option>${'${options(topics, \'\')}'}</select>`), 'client "Ask for an update" modal lists the topics');
ok(client.includes('<label class="span2">Note (optional)<input name="note" maxlength="1000"></label>'), 'client "Ask for an update": "Note (optional)" is unchanged');
ok(client.includes('if (!UPDATE_TOPICS.includes(f.topic))'), 'client modal checks the picked topic against UPDATE_TOPICS (so the new option passes)');
ok(src('js/data/order-overview.js').includes('updateTopics: UPDATE_TOPICS') && src('js/data/mock-part-agent.js').includes('updateTopics: UPDATE_TOPICS'), 'hosted and mock overviews both hand UPDATE_TOPICS to the forms');

// 3. roles that send: Buyer Agent, Listing Agent, Client-Buyer, Client-Seller
const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
const senders = [['u-bagent', 'Buyer Agent'], ['u-lagent', 'Listing Agent'], ['u-buyer', 'Client-Buyer'], ['u-seller', 'Client-Seller']];
for (const [u, role] of senders) {
  await api.signInDev(u);
  const ov = await api.getOrderOverview('deal-1');
  ok(ov.canRequestUpdate === true && ov.updateTopics.includes(G), role + ' sees Request Update with "General File Update" on deal-1');
  const row = await api.requestUpdate('deal-1', { topic: G, note: '' });
  ok(row.topic === G && row.note === '' && row.status === 'open', role + ' can send "General File Update" with no note');
  let dup = '';
  try { await api.requestUpdate('deal-1', { topic: G, note: 'again' }); } catch (e) { dup = e.message; }
  ok(/already asked/i.test(dup), role + ': a second open "General File Update" gets the usual already-asked message');
  const mine = await api.listUpdateRequests('deal-1');
  ok(mine.some((r) => r.topic === G && r.requestedBy === u), role + ' sees their "General File Update" request in the list');
}
await api.signInDev('u-buyer');
let blank = '';
try { await api.requestUpdate('deal-1', { topic: '', note: 'x' }); } catch (e) { blank = e.message; }
ok(blank === 'Pick what you want an update on.', 'a blank topic is still refused with "Pick what you want an update on."');
let made = '';
try { await api.requestUpdate('deal-1', { topic: 'Something else', note: '' }); } catch (e) { made = e.message; }
ok(made === 'Pick what you want an update on.', 'a topic that is not in the list is still refused');
const noted = await api.requestUpdate('deal-2', { topic: G, note: 'Please tell me where things stand.' });
ok(noted.note === 'Please tell me where things stand.', 'an optional note is saved with "General File Update"');

// 4. roles that view / answer: TC, Processor, Preprocessor, Admin, Super admin see the request and its topic
for (const [u, role] of [['u-tc', 'Transaction Coordinator'], ['u-proc', 'Processor'], ['u-preproc', 'Preprocessor'], ['u-adam', 'Admin'], ['u-admin', 'Super admin']]) {
  await api.signInDev(u);
  const ov = await api.getOrderOverview('deal-1');
  ok(ov.canRequestUpdate === false && ov.canAnswerUpdates === true, role + ' does not send Request Update but can answer requests');
  const rows = await api.listUpdateRequests('deal-1');
  ok(rows.filter((r) => r.topic === G).length === 4, role + ' sees all four "General File Update" requests on deal-1');
}
await api.signInDev('u-proc');
const open = (await api.listUpdateRequests('deal-1')).find((r) => r.topic === G && r.status === 'open');
await api.respondUpdateRequest(open.id, { response: 'Everything is on track for closing.' });
await api.signInDev(open.requestedBy);
ok((await api.listUpdateRequests('deal-1')).some((r) => r.id === open.id && r.status === 'answered' && r.topic === G), 'the requester sees the Processor answer on their "General File Update" request');
for (const [u, role] of [['u-proc', 'Processor'], ['u-tc', 'Transaction Coordinator']]) {
  await api.signInDev(u);
  let msg = '';
  try { await api.requestUpdate('deal-1', { topic: G, note: '' }); } catch (e) { msg = e.message; }
  ok(/agents and clients/.test(msg), role + ' still cannot send a Request Update');
}

// 5. NG-16 follow-up: the database topic check on TEST (update_requests_topic_check) must allow every UPDATE_TOPICS topic.
// The earlier version of this section said no CHECK limited the topics, because the repo baseline has none; TEST does
// have one (six topics only), which made saving "General File Update" fail in the post-merge walkthrough.
const schema = src('supabase/baseline/test_schema.sql');
ok(/create table if not exists public\.update_requests \([^;]*topic text not null/.test(schema), 'update_requests.topic is plain text');
const MIG = 'supabase/migrations/20261221163000_ng16_update_requests_topic_check.sql';
const mig = src(MIG);
const body = mig.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
ok(/alter table public\.update_requests drop constraint if exists update_requests_topic_check;/.test(body), 'the follow-up migration drops update_requests_topic_check only if it exists (safe to rerun)');
const add = body.match(/add constraint update_requests_topic_check check \(topic = any \(array\[([\s\S]*?)\]\)\);/);
ok(!!add, 'the follow-up migration re-adds update_requests_topic_check as a list of allowed topics');
const allowed = add ? [...add[1].matchAll(/'((?:[^']|'')*)'::text/g)].map((m) => m[1].replace(/''/g, "'")) : [];
ok(allowed.includes(G), 'update_requests_topic_check allows "General File Update"');
for (const t of UPDATE_TOPICS) ok(allowed.includes(t), 'update_requests_topic_check allows the portal topic "' + t + '"');
ok(OLD.every((t) => allowed.includes(t)), 'the six earlier topics are still allowed');
ok(allowed.length === UPDATE_TOPICS.length && allowed.every((t) => UPDATE_TOPICS.includes(t)), 'the database list and UPDATE_TOPICS are the same topics, nothing extra');
ok(!/\b(drop table|delete|truncate|update public|policy|grant|revoke)\b/i.test(body), 'the follow-up migration changes only the topic check (no rows, policies or grants touched)');

console.log(fail ? fail + ' failed' : 'NG-16 passed');
if (fail) process.exit(1);
