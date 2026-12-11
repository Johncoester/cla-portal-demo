// MF-138 (Matt Landsberg, confirmed Dec 9 2026): an email arriving in a Processor's Gmail with a CLA file number in the subject is saved on
// that file's Email tab too. gmail-sync logic (supabase/functions/_shared/gmail-handlers.mjs syncAccount) with fake Gmail and database.
import assert from 'node:assert/strict';
import { syncAccount, fileNumbersIn, SUBJECT_ROUTE_MAX } from '../supabase/functions/_shared/gmail-handlers.mjs';

assert.deepEqual(fileNumbersIn('Payoff for md-26-97207'), ['MD-26-97207']);
assert.deepEqual(fileNumbersIn('Re: FL-26-12345 / FL-26-12345 and VA-26-1234'), ['FL-26-12345', 'VA-26-1234']);
assert.deepEqual(fileNumbersIn('Call me at 301-555-1212, order 2026-12'), [], 'phone numbers and dates are not file numbers');
assert.deepEqual(fileNumbersIn(''), []);

const DEAL = 'deal-md'; const DEAL2 = 'deal-linked';
const b64 = (s) => Buffer.from(s).toString('base64url');
function run({ routing = true, history, subjects = {}, files = { 'MD-26-97207': DEAL }, known = [], linked = [{ gmail_thread_id: 'tLinked', deal_id: DEAL2, linked_at: new Date().toISOString() }], failMeta = [] } = {}) {
  const calls = { svc: [], fetch: [] }; const recorded = [];
  const google = (url) => {
    if (url.includes('oauth2.googleapis.com/token')) return { status: 200, body: { access_token: 'ya29.x' } };
    if (url.endsWith('/profile')) return { status: 200, body: { historyId: '999' } };
    if (url.includes('/history?')) return { status: 200, body: { historyId: '950', history: [{ messagesAdded: history }] } };
    const mm = url.match(/\/messages\/([^/?]+)\?format=(metadata|full)/);
    if (mm) { const id = mm[1]; const h = history.find((x) => x.message.id === id); if (!h || failMeta.includes(id)) return { status: 500, body: null };
      const subject = subjects[id] || 'Hello';
      if (mm[2] === 'metadata') return { status: 200, body: { id, threadId: h.message.threadId, payload: { headers: [{ name: 'Subject', value: subject }] } } };
      return { status: 200, body: { id, threadId: h.message.threadId, labelIds: h.message.labelIds, internalDate: '1794000000000', snippet: 's', payload: { headers: [{ name: 'From', value: 'lender@example.test' }, { name: 'Subject', value: subject }], parts: [{ mimeType: 'text/html', body: { data: b64('<p>hi</p>') } }] } } }; }
    return { status: 404, body: {} };
  };
  const deps = { projectRef: 'aqcervntopidtcazcmlv', clientId: 'c', clientSecret: 's', headers: {}, now: () => Date.now(), newId: () => 'n1',
    fetch: async (url, init = {}) => { calls.fetch.push(url); const r = google(url, init); return { ok: r.status < 300, status: r.status, headers: { get: () => null }, json: async () => r.body, text: async () => JSON.stringify(r.body) }; },
    storeAttachment: async () => {},
    svc: async (fn, args) => { calls.svc.push({ fn, args });
      if (fn === 'gmail_svc_token') return [{ email: 'proc@clatitle.com', refresh_token: 'r', history_id: '800', status: 'connected' }];
      if (fn === 'gmail_svc_linked_threads') return linked;
      if (fn === 'gmail_svc_subject_routing') return routing;
      if (fn === 'gmail_svc_files_by_number') return args.p_numbers.filter((n) => files[n]).map((n) => ({ file_number: n, deal_id: files[n] }));
      if (fn === 'gmail_svc_known_messages') return args.p_ids.filter((x) => known.includes(x) || recorded.some((r) => r.gmail_message_id === x));
      if (fn === 'gmail_svc_record') { recorded.push(args.p); return 'rec'; }
      return null; } };
  return syncAccount(deps, { profile_id: 'proc', email: 'proc@clatitle.com' }).then((out) => ({ out, calls, recorded }));
}
const msg = (id, threadId, labelIds = ['INBOX']) => ({ message: { id, threadId, labelIds } });

{ const { out, recorded, calls } = await run({ history: [msg('m1', 't1'), msg('m2', 't2'), msg('m3', 't3', ['SENT']), msg('m4', 't4', ['SPAM']), msg('m5', 'tLinked')],
    subjects: { m1: 'Payoff letter for MD-26-97207', m2: 'Lunch?', m3: 'MD-26-97207 sent by me', m4: 'MD-26-97207 spam', m5: 'Re: reply' } });
  assert.deepEqual(recorded.map((r) => [r.gmail_message_id, r.deal_id]).sort(), [['m1', DEAL], ['m5', DEAL2]], 'subject file number saved on that file; linked replies still saved');
  assert.equal(recorded.find((r) => r.gmail_message_id === 'm1').direction, 'in');
  assert.ok(!calls.fetch.some((u) => u.includes('/messages/m3') || u.includes('/messages/m4')), 'sent and spam are never opened');
  assert.ok(!calls.fetch.some((u) => u.includes('/messages/m2?format=full')), 'a subject without a file number: only the Subject header is read');
  assert.ok(calls.svc.some((c) => c.fn === 'gmail_svc_update_account' && c.args.p_history === '950'), 'cursor moves');
  assert.equal(out.stored, 2); }
{ const { recorded, calls } = await run({ routing: false, history: [msg('m1', 't1'), msg('m5', 'tLinked')], subjects: { m1: 'MD-26-97207' } });
  assert.deepEqual(recorded.map((r) => r.gmail_message_id), ['m5'], 'routing off (sales, agents): only linked threads, as before');
  assert.ok(!calls.fetch.some((u) => u.includes('/messages/m1')), 'routing off: other mail is never opened'); }
{ const { recorded } = await run({ history: [msg('m1', 't1')], subjects: { m1: 'Order VA-26-00000' } });
  assert.deepEqual(recorded, [], 'a file number that does not exist: nothing saved'); }
{ const { recorded, calls } = await run({ history: [msg('m1', 't1')], subjects: { m1: 'MD-26-97207' }, known: ['m1'] });
  assert.deepEqual(recorded, [], 'already saved: skipped'); assert.ok(!calls.fetch.some((u) => u.includes('/messages/m1')), 'already saved: not opened'); }
{ const { recorded } = await run({ history: [msg('m1', 't1'), msg('m2', 't1')], subjects: { m1: 'MD-26-97207 docs', m2: 'Re: MD-26-97207 docs' } });
  assert.deepEqual(recorded.map((r) => r.gmail_message_id).sort(), ['m1', 'm2'], 'two messages of one thread'); }
{ const { recorded, calls } = await run({ history: [msg('m1', 't1')], subjects: { m1: 'MD-26-97207' }, failMeta: ['m1'] });
  assert.deepEqual(recorded, []); assert.ok(calls.svc.some((c) => c.fn === 'gmail_svc_update_account' && c.args.p_history === '950'), 'an unreadable message does not hold the cursor'); }
{ const { recorded } = await run({ linked: [], history: [msg('m1', 't1')], subjects: { m1: 'MD-26-97207' } });
  assert.deepEqual(recorded.map((r) => r.gmail_message_id), ['m1'], 'works for a mailbox with no linked threads yet'); }
{ const many = Array.from({ length: SUBJECT_ROUTE_MAX + 5 }, (_, i) => msg('x' + i, 'tx' + i)); const { out, calls } = await run({ history: many });
  assert.equal(calls.fetch.filter((u) => u.includes('format=metadata')).length, SUBJECT_ROUTE_MAX, 'metadata reads are capped per run'); assert.equal(out.skipped, 5); }
console.log('mf-138 subject routing: ok');
